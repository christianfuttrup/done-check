import type { getOctokit } from "@actions/github";
import { ResolvedIssue } from "../types";

type Octokit = ReturnType<typeof getOctokit>;

interface ClosingRefsResponse {
	repository: {
		pullRequest: {
			closingIssuesReferences: {
				nodes: Array<{
					number: number;
					title: string;
					body: string | null;
				}>;
			};
		};
	};
}

const CLOSING_REFS_QUERY = `
  query ($owner: String!, $repo: String!, $pr: Int!) {
    repository(owner: $owner, name: $repo) {
      pullRequest(number: $pr) {
        closingIssuesReferences(first: 5) {
          nodes { number title body }
        }
      }
    }
  }
`;

export async function resolveLinkedIssue(
	octokit: Octokit,
	owner: string,
	repo: string,
	prNumber: number,
	prBody: string,
): Promise<ResolvedIssue | null> {
	// 1. Closing references.
	try {
		const data = await octokit.graphql<ClosingRefsResponse>(
			CLOSING_REFS_QUERY,
			{
				owner,
				repo,
				pr: prNumber,
			},
		);
		const nodes =
			data.repository?.pullRequest?.closingIssuesReferences?.nodes ?? [];
		if (nodes.length > 0) {
			const first = nodes[0];
			return {
				number: first.number,
				title: first.title,
				body: first.body ?? "",
				via: "closing-reference",
			};
		}
	} catch {
		// GraphQL can fail on some token scopes; fall through to the body scan.
	}

	// 2. #<number> mentions in the PR body.
	const mentioned = [...(prBody ?? "").matchAll(/#(\d+)/g)].map((m) =>
		Number(m[1]),
	);
	for (const num of mentioned) {
		if (num === prNumber) continue;
		try {
			const { data: issue } = await octokit.rest.issues.get({
				owner,
				repo,
				issue_number: num,
			});
			// Skip pull requests (they also live under /issues) and closed issues.
			if (issue.pull_request) continue;
			if (issue.state !== "open") continue;
			return {
				number: issue.number,
				title: issue.title,
				body: issue.body ?? "",
				via: "body-mention",
			};
		} catch {
			// Not found or inaccessible; try the next mention.
		}
	}

	return null;
}
