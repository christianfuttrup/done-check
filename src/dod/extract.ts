import { DodSource } from "../config";

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const DOD_HEADING_RE =
	/\b(definition of done|acceptance criteria|done when)\b/i;
const AC_HEADING_RE = /^ac\b/i; // short "AC" heading
const LIST_ITEM_RE = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.+?)\s*$/;
const CHECKBOX_RE = /^\s*[-*+]\s+\[([ xX])\]\s+(.+?)\s*$/;

/**
 * Extract criteria from `text` according to `source`:
 *   acceptance-criteria -> only the list under a DoD/AC heading
 *   checkboxes          -> only checkbox list items anywhere
 *   auto / pr-template  -> heading first, then fall back to checkboxes
 */
export function extractDod(text: string, source: DodSource): string[] | null {
	if (!text) return null;

	if (source === "acceptance-criteria") {
		return nonEmpty(extractByHeading(text));
	}
	if (source === "checkboxes") {
		return nonEmpty(extractCheckboxes(text));
	}
	// auto and pr-template both try heading, then checkboxes.
	return nonEmpty(extractByHeading(text) ?? extractCheckboxes(text));
}

/** Collect list items under the first DoD/Acceptance-Criteria heading. */
function extractByHeading(text: string): string[] | null {
	const lines = text.split(/\r?\n/);
	let inSection = false;
	let sectionLevel = 0;
	const items: string[] = [];

	for (const line of lines) {
		const heading = line.match(HEADING_RE);
		if (heading) {
			const level = heading[1].length;
			const title = heading[2].trim();
			if (
				!inSection &&
				(DOD_HEADING_RE.test(title) || AC_HEADING_RE.test(title))
			) {
				inSection = true;
				sectionLevel = level;
				continue;
			}
			if (inSection && level <= sectionLevel) {
				break; // next section of same or higher rank ends the DoD block
			}
			continue;
		}
		if (inSection) {
			const item = line.match(LIST_ITEM_RE);
			if (item) items.push(item[2].trim());
		}
	}

	return items.length > 0 ? items : null;
}

/** Collect every checkbox list item in the text. */
function extractCheckboxes(text: string): string[] | null {
	const items: string[] = [];
	for (const line of text.split(/\r?\n/)) {
		const m = line.match(CHECKBOX_RE);
		if (m) items.push(m[2].trim());
	}
	return items.length > 0 ? items : null;
}

function nonEmpty(items: string[] | null): string[] | null {
	if (!items) return null;
	const cleaned = items.filter((i) => i.length > 0);
	return cleaned.length > 0 ? cleaned : null;
}
