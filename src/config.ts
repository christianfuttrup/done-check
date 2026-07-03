import * as fs from "fs";
import * as path from "path";
import * as yaml from "js-yaml";

export type DodSource =
	| "auto"
	| "acceptance-criteria"
	| "checkboxes"
	| "pr-template";

export interface Config {
	model: string;
	runOn: string[];
	dodSource: DodSource;
	maxDiffKb: number;
	inferWhenMissing: boolean;
	strictMode: boolean;
}

export const DEFAULT_CONFIG: Config = {
	model: "claude-sonnet-4-6",
	runOn: ["opened", "ready_for_review", "synchronize"],
	dodSource: "auto",
	maxDiffKb: 200,
	inferWhenMissing: true,
	strictMode: false,
};

/**
 * Load config from `configPath` (relative to the workspace) if present, and
 * overlay it on the defaults. Unknown keys are ignored; missing keys keep the
 * default. Never throws on a missing file.
 */
export function loadConfig(workspace: string, configPath: string): Config {
	const abs = path.resolve(workspace, configPath);
	let raw: unknown = {};
	if (fs.existsSync(abs)) {
		const parsed = yaml.load(fs.readFileSync(abs, "utf8"));
		if (parsed && typeof parsed === "object") {
			raw = parsed;
		}
	}
	const r = raw as Record<string, unknown>;
	return {
		model: typeof r.model === "string" ? r.model : DEFAULT_CONFIG.model,
		runOn: Array.isArray(r.run_on)
			? (r.run_on as unknown[]).map(String)
			: DEFAULT_CONFIG.runOn,
		dodSource: isDodSource(r.dod_source)
			? r.dod_source
			: DEFAULT_CONFIG.dodSource,
		maxDiffKb:
			typeof r.max_diff_kb === "number" && r.max_diff_kb > 0
				? r.max_diff_kb
				: DEFAULT_CONFIG.maxDiffKb,
		inferWhenMissing:
			typeof r.infer_when_missing === "boolean"
				? r.infer_when_missing
				: DEFAULT_CONFIG.inferWhenMissing,
		strictMode:
			typeof r.strict_mode === "boolean"
				? r.strict_mode
				: DEFAULT_CONFIG.strictMode,
	};
}

function isDodSource(v: unknown): v is DodSource {
	return (
		v === "auto" ||
		v === "acceptance-criteria" ||
		v === "checkboxes" ||
		v === "pr-template"
	);
}
