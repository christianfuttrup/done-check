// Builds and upserts the single, live-updating DoneCheck comment on the PR.

import type { getOctokit } from "@actions/github";
import {
	DodResult,
	GradedCriterion,
	Outstanding,
	DiffResult,
	VerdictStatus,
} from "../types";

type Octokit = ReturnType<typeof getOctokit>;

const MARKER = "<!-- donecheck:v1 -->";

const STATUS_LABEL: Record<VerdictStatus, string> = {
	met: "✅ Met",
	not_met: "⚠️ Not met",
	unknown: "❔ Can’t tell",
};

/** Render the full comment body. */
export function buildCommentBody(params: {
	issueNumber: number;
	dod: DodResult;
	graded: GradedCriterion[];
	outstanding: Outstanding;
	diff: DiffResult;
}): string {
	const { issueNumber, dod, graded, outstanding, diff } = params;

	const met = graded.filter((g) => g.verdict.status === "met").length;
	const total = graded.length;
	const outstandingCount = outstanding.missing.length;
	const manualCount = outstanding.needsManualCheck.length;

	const lines: string[] = [];
	lines.push(MARKER);
	lines.push("## DoneCheck");
	lines.push("");
	lines.push(
		`**${met}/${total} criteria met** · ⚠️ ${outstandingCount} outstanding · ❔ ${manualCount} need manual check`,
	);
	lines.push("");
	lines.push(`Checked against the Definition of Done in #${issueNumber}.`);
	if (dod.inferred) {
		lines.push("");
		lines.push(
			"> ℹ️ **No explicit Definition of Done was found, so these criteria were inferred from the issue.** " +
				'Add an "Acceptance Criteria" or "Definition of Done" section to the issue to make future checks precise.',
		);
	}

	// Criterion table.
	lines.push("");
	lines.push("| Criterion | Status | Evidence |");
	lines.push("| :-- | :-- | :-- |");
	for (const g of graded) {
		lines.push(
			`| ${escapeCell(g.text)} | ${STATUS_LABEL[g.verdict.status]} | ${escapeCell(g.verdict.evidence)} |`,
		);
	}

	// Outstanding (missing in code).
	if (outstanding.missing.length > 0) {
		lines.push("");
		lines.push("### ⚠️ Outstanding (missing in the code)");
		for (const g of outstanding.missing) {
			lines.push(`- [ ] ${g.verdict.evidence || g.text}`);
		}
	}

	// Needs manual check.
	if (outstanding.needsManualCheck.length > 0) {
		lines.push("");
		lines.push("### ❔ Needs manual check (can’t be judged from the diff)");
		for (const g of outstanding.needsManualCheck) {
			lines.push(
				`- [ ] ${g.text}${g.verdict.evidence ? ` — ${g.verdict.evidence}` : ""}`,
			);
		}
	}

	if (met === total && outstandingCount === 0 && manualCount === 0) {
		lines.push("");
		lines.push("🎉 Every criterion is satisfied by the code in this PR.");
	}

	if (diff.truncated) {
		lines.push("");
		lines.push(
			`_Note: the diff was large, so only ${diff.filesConsidered} of ${diff.filesTotal} changed files were considered._`,
		);
	}

	lines.push("");
	lines.push(
		"<sub>🤖 Posted by DoneCheck. This is advisory, not a merge gate.</sub>",
	);

	return lines.join("\n");
}

/** Create the comment, or edit the existing DoneCheck comment if one exists. */
export async function upsertComment(
	octokit: Octokit,
	owner: string,
	repo: string,
	prNumber: number,
	body: string,
): Promise<void> {
	const comments = await octokit.paginate(octokit.rest.issues.listComments, {
		owner,
		repo,
		issue_number: prNumber,
		per_page: 100,
	});

	const existing = comments.find((c) => (c.body ?? "").includes(MARKER));
	if (existing) {
		await octokit.rest.issues.updateComment({
			owner,
			repo,
			comment_id: existing.id,
			body,
		});
	} else {
		await octokit.rest.issues.createComment({
			owner,
			repo,
			issue_number: prNumber,
			body,
		});
	}
}

/** Post a plain informational comment (e.g. no linked issue found), upserted. */
export async function upsertNotice(
	octokit: Octokit,
	owner: string,
	repo: string,
	prNumber: number,
	message: string,
): Promise<void> {
	const body = `${MARKER}\n## DoneCheck\n\n${message}`;
	await upsertComment(octokit, owner, repo, prNumber, body);
}

function escapeCell(text: string): string {
	return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}
