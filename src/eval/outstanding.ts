import { GradedCriterion, Outstanding, Verdict } from "../types";

export function grade(
	criteria: string[],
	verdicts: Verdict[],
): GradedCriterion[] {
	return criteria.map((text, i) => ({
		text,
		verdict: verdicts[i],
	}));
}

export function splitOutstanding(graded: GradedCriterion[]): Outstanding {
	return {
		missing: graded.filter((g) => g.verdict.status === "not_met"),
		needsManualCheck: graded.filter((g) => g.verdict.status === "unknown"),
	};
}
