import type { getOctokit } from "@actions/github";
import { DiffResult } from "../types";

type Octokit = ReturnType<typeof getOctokit>;

export async function fetchDiff(
	octokit: Octokit,
	owner: string,
	repo: string,
	prNumber: number,
	maxDiffKb: number,
): Promise<DiffResult> {
	const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
		owner,
		repo,
		pull_number: prNumber,
		per_page: 100,
	});

	const maxBytes = maxDiffKb * 1024;
	const parts: string[] = [];
	let bytes = 0;
	let considered = 0;
	let truncated = false;

	for (const file of files) {
		const header = `\n### ${file.status}: ${file.filename} (+${file.additions} -${file.deletions})\n`;
		const patch = file.patch
			? `${file.patch}\n`
			: "(no textual patch: binary or too large)\n";
		const chunk = header + patch;
		const chunkBytes = Buffer.byteLength(chunk, "utf8");

		if (bytes + chunkBytes > maxBytes) {
			truncated = true;
			break;
		}
		parts.push(chunk);
		bytes += chunkBytes;
		considered += 1;
	}

	return {
		text: parts.join("") || "(no changes detected)",
		truncated,
		filesConsidered: considered,
		filesTotal: files.length,
	};
}
