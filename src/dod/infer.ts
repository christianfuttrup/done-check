import { LlmClient } from "../llm/client";

const SYSTEM = [
	"You turn a software issue into a short, concrete Definition of Done.",
	"Produce testable acceptance criteria a reviewer could check against a code change.",
	"Prefer 3 to 6 criteria. Each must be specific and verifiable, not vague.",
	"Do not invent requirements the issue does not imply. Stay grounded in the issue text.",
].join(" ");

const SCHEMA = {
	type: "object",
	properties: {
		criteria: {
			type: "array",
			items: { type: "string" },
			description: "Concrete, testable acceptance criteria, 3-6 items.",
		},
	},
	required: ["criteria"],
};

export async function inferDod(
	llm: LlmClient,
	issueTitle: string,
	issueBody: string,
): Promise<string[]> {
	const user = [
		"Infer the Definition of Done for this issue.",
		"",
		`Title: ${issueTitle}`,
		"",
		"Body:",
		issueBody || "(no description provided)",
	].join("\n");

	const result = await llm.structured<{ criteria: string[] }>({
		system: SYSTEM,
		user,
		toolName: "record_definition_of_done",
		toolDescription:
			"Record the inferred Definition of Done as a list of criteria.",
		schema: SCHEMA,
		maxTokens: 1024,
	});

	return (result.criteria ?? [])
		.map((c) => c.trim())
		.filter((c) => c.length > 0);
}
