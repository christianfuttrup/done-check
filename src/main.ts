import * as core from "@actions/core";
import * as github from "@actions/github";

import { loadConfig } from "./config";
import { resolveLinkedIssue } from "./github/issue-resolver";
import { fetchDiff } from "./github/diff";
import {
	buildCommentBody,
	upsertComment,
	upsertNotice,
} from "./github/comment";
import { extractDod } from "./dod/extract";
import { inferDod } from "./dod/infer";
import { evaluateCriteria } from "./eval/evaluate";
import { grade, splitOutstanding } from "./eval/outstanding";
import { createClient } from "./llm/client";
import { DodResult } from "./types";

type Octokit = ReturnType<typeof github.getOctokit>;

async function run(): Promise<void> {
	const apiKey = core.getInput("anthropic_api_key", { required: true });
	const token =
		core.getInput("github_token") || process.env.GITHUB_TOKEN || "";
	const configPath = core.getInput("config_path") || ".github/donecheck.yml";
	const workspace = process.env.GITHUB_WORKSPACE || process.cwd();

	const context = github.context;
	const pr = context.payload.pull_request;
	if (!pr) {
		core.info(
			"No pull_request in the event payload. DoneCheck only runs on pull requests. Skipping.",
		);
		return;
	}
	if (pr.draft) {
		core.info("Pull request is a draft. Skipping.");
		return;
	}

	const config = loadConfig(workspace, configPath);

	const action = context.payload.action;
	if (action && !config.runOn.includes(action)) {
		core.info(
			`Event action "${action}" is not in run_on (${config.runOn.join(", ")}). Skipping.`,
		);
		return;
	}

	const octokit = github.getOctokit(token);
	const { owner, repo } = context.repo;
	const prNumber = pr.number as number;
	const headSha = (pr.head?.sha as string) || context.sha;

	// 1. Resolve the linked issue.
	const issue = await resolveLinkedIssue(
		octokit,
		owner,
		repo,
		prNumber,
		pr.body ?? "",
	);
	if (!issue) {
		core.info("No linked issue found.");
		await upsertNotice(
			octokit,
			owner,
			repo,
			prNumber,
			"I couldn't find an issue linked to this PR, so there's no Definition of Done to check against. " +
				"Link one by adding `Closes #123` to the PR description, mentioning `#123` in the body, " +
				"or naming the issue number in the branch.",
		);
		await setCheck(
			octokit,
			owner,
			repo,
			headSha,
			"neutral",
			"No linked issue",
			"DoneCheck found no issue to check against.",
		);
		return;
	}

	// 2. Extract or infer the Definition of Done.
	const llm = createClient(apiKey, config.model);
	const sourceText =
		config.dodSource === "pr-template" ? (pr.body ?? "") : issue.body;
	const explicit = extractDod(sourceText, config.dodSource);

	let dod: DodResult;
	if (explicit && explicit.length > 0) {
		dod = { criteria: explicit, inferred: false };
	} else if (config.inferWhenMissing) {
		core.info(
			"No explicit Definition of Done found. Inferring from the issue.",
		);
		const inferred = await inferDod(llm, issue.title, issue.body);
		dod = { criteria: inferred, inferred: true };
	} else {
		await upsertNotice(
			octokit,
			owner,
			repo,
			prNumber,
			`Issue #${issue.number} has no Definition of Done, and inference is disabled. ` +
				'Add an "Acceptance Criteria" or "Definition of Done" section to the issue.',
		);
		await setCheck(
			octokit,
			owner,
			repo,
			headSha,
			"neutral",
			"No Definition of Done",
			"No DoD found and inference disabled.",
		);
		return;
	}

	if (dod.criteria.length === 0) {
		await upsertNotice(
			octokit,
			owner,
			repo,
			prNumber,
			`I couldn't derive any Definition-of-Done criteria from issue #${issue.number}.`,
		);
		await setCheck(
			octokit,
			owner,
			repo,
			headSha,
			"neutral",
			"No criteria",
			"Could not derive any criteria.",
		);
		return;
	}

	// 3. Fetch the diff and grade each criterion.
	const diff = await fetchDiff(
		octokit,
		owner,
		repo,
		prNumber,
		config.maxDiffKb,
	);
	const verdicts = await evaluateCriteria(
		llm,
		issue.title,
		dod.criteria,
		diff.text,
	);
	const graded = grade(dod.criteria, verdicts);
	const outstanding = splitOutstanding(graded);

	// 4. Post the live comment.
	const body = buildCommentBody({
		issueNumber: issue.number,
		dod,
		graded,
		outstanding,
		diff,
	});
	await upsertComment(octokit, owner, repo, prNumber, body);

	// 5. Summarise as a check run.
	const metCount = graded.filter((g) => g.verdict.status === "met").length;
	const total = graded.length;
	const hasOutstanding = outstanding.missing.length > 0;
	const title =
		hasOutstanding || outstanding.needsManualCheck.length > 0
			? `${metCount}/${total} met · ${outstanding.missing.length} outstanding · ${outstanding.needsManualCheck.length} to check`
			: `All ${total} criteria met`;
	const conclusion =
		config.strictMode && hasOutstanding ? "failure" : "neutral";
	await setCheck(octokit, owner, repo, headSha, conclusion, title, body);

	core.info(`DoneCheck complete: ${title}`);
}

async function setCheck(
	octokit: Octokit,
	owner: string,
	repo: string,
	headSha: string,
	conclusion: "neutral" | "failure" | "success",
	title: string,
	summary: string,
): Promise<void> {
	try {
		await octokit.rest.checks.create({
			owner,
			repo,
			name: "DoneCheck",
			head_sha: headSha,
			status: "completed",
			conclusion,
			output: { title, summary: summary.slice(0, 65000) },
		});
	} catch (err) {
		// checks:write may not be granted; the comment is the primary output anyway.
		core.warning(`Could not create check run: ${(err as Error).message}`);
	}
}

run().catch((err) => {
	core.setFailed(`DoneCheck failed: ${(err as Error).message}`);
});
