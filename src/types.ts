export type VerdictStatus = "met" | "not_met" | "unknown";
export type Confidence = "high" | "medium" | "low";

export interface ResolvedIssue {
	number: number;
	title: string;
	body: string;
	/** How the issue was linked to the PR, for transparency in the comment. */
	via: "closing-reference" | "body-mention";
}

export interface DodResult {
	/** The Definition-of-Done criteria, one string each. */
	criteria: string[];
	/** True when no explicit DoD was found and the criteria were inferred by the LLM. */
	inferred: boolean;
}

export interface Verdict {
	/** Index into the criteria array this verdict refers to. */
	index: number;
	status: VerdictStatus;
	/** Short justification, ideally with a file:line pointer. */
	evidence: string;
	confidence: Confidence;
}

/** A criterion paired with its verdict, ready for rendering. */
export interface GradedCriterion {
	text: string;
	verdict: Verdict;
}

export interface Outstanding {
	/** not_met criteria: concrete todos, things missing from the code. */
	missing: GradedCriterion[];
	/** unknown criteria: cannot be judged from the diff, need a human. */
	needsManualCheck: GradedCriterion[];
}

export interface DiffResult {
	/** Rendered diff text passed to the model. */
	text: string;
	/** True if the diff was capped by max_diff_kb. */
	truncated: boolean;
	filesConsidered: number;
	filesTotal: number;
}
