import { LlmClient } from "../llm/client";
import { Verdict } from "../types";

const SYSTEM = [
	"You check whether a pull request diff satisfies each Definition-of-Done criterion.",
	"You can only see the diff, not a running application.",
	"For each criterion return one of:",
	'- "met": the diff clearly satisfies it.',
	'- "not_met": the diff clearly does NOT satisfy it (work is missing).',
	'- "unknown": you cannot tell from the diff alone (runtime, visual, or external behaviour).',
	'Critical rule: prefer "unknown" over a confident but unsupported "met" or "not_met".',
	"Overclaiming is worse than admitting uncertainty.",
	'In "evidence", be concrete and cite a file and line or hunk when you can.',
	'For "not_met", say specifically what is missing so a developer knows what to do.',
].join("\n");

const SCHEMA = {
	type: "object",
	properties: {
		verdicts: {
			type: "array",
			items: {
				type: "object",
				properties: {
					index: {
						type: "integer",
						description: "The criterion index being judged.",
					},
					status: {
						type: "string",
						enum: ["met", "not_met", "unknown"],
					},
					evidence: {
						type: "string",
						description:
							"Short justification with a file:line pointer when possible.",
					},
					confidence: {
						type: "string",
						enum: ["high", "medium", "low"],
					},
				},
				required: ["index", "status", "evidence", "confidence"],
			},
		},
	},
	required: ["verdicts"],
};

export async function evaluateCriteria(
	llm: LlmClient,
	issueTitle: string,
	criteria: string[],
	diffText: string,
): Promise<Verdict[]> {
	const numbered = criteria.map((c, i) => `${i}. ${c}`).join("\n");
	const user = [
		`Issue: ${issueTitle}`,
		"",
		"Definition of Done (index. criterion):",
		numbered,
		"",
		"Pull request diff:",
		diffText,
		"",
		"Return one verdict per criterion index above.",
	].join("\n");

	const result = await llm.structured<{ verdicts: Verdict[] }>({
		system: SYSTEM,
		user,
		toolName: "record_verdicts",
		toolDescription: "Record one verdict per Definition-of-Done criterion.",
		schema: SCHEMA,
		maxTokens: 4096,
	});

	return normalise(result.verdicts ?? [], criteria.length);
}

/**
 * Guarantee exactly one verdict per criterion, in index order. Any criterion
 * the model skipped is treated as "unknown" so nothing silently disappears.
 */
function normalise(verdicts: Verdict[], count: number): Verdict[] {
	const byIndex = new Map<number, Verdict>();
	for (const v of verdicts) {
		if (typeof v.index === "number" && v.index >= 0 && v.index < count) {
			byIndex.set(v.index, v);
		}
	}
	const out: Verdict[] = [];
	for (let i = 0; i < count; i++) {
		out.push(
			byIndex.get(i) ?? {
				index: i,
				status: "unknown",
				evidence:
					"The model did not return a verdict for this criterion.",
				confidence: "low",
			},
		);
	}
	return out;
}
