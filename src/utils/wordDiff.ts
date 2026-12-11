export interface WordDiffSegment {
	type: "equal" | "add" | "del";
	text: string;
}

export interface WordDiffResult {
	segments: WordDiffSegment[];
	additions: number;
	deletions: number;
}

export interface ExtractedEditDiff {
	filePath: string;
	oldText: string;
	newText: string;
	isNewFile?: boolean;
}

/** Tokenize text into words, whitespace, and newlines for word-level diffing. */
function tokenizeForDiff(text: string): string[] {
	if (!text) return [];
	return text.match(/\S+|\s+/g) ?? [];
}

/**
 * Compute a word-level diff between `oldText` and `newText` using LCS.
 * Falls back to a coarse line-level diff for very large inputs to stay fast.
 */
export function computeWordDiff(oldText: string, newText: string): WordDiffResult {
	const oldTokens = tokenizeForDiff(oldText);
	const newTokens = tokenizeForDiff(newText);

	const m = oldTokens.length;
	const n = newTokens.length;

	// Guard against O(m*n) blowup on huge files
	if (m * n > 120_000) {
		const oldLines = oldText ? oldText.split("\n") : [];
		const newLines = newText ? newText.split("\n") : [];
		const segments: WordDiffSegment[] = [];
		if (oldText) segments.push({ type: "del", text: oldText });
		if (newText) segments.push({ type: "add", text: newText });
		return {
			segments,
			additions: newLines.length,
			deletions: oldLines.length,
		};
	}

	// Build LCS DP table
	const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
	for (let i = 1; i <= m; i++) {
		const row = dp[i]!;
		const prevRow = dp[i - 1]!;
		const tokA = oldTokens[i - 1];
		for (let j = 1; j <= n; j++) {
			if (tokA === newTokens[j - 1]) {
				row[j] = (prevRow[j - 1] ?? 0) + 1;
			} else {
				const up = prevRow[j] ?? 0;
				const left = row[j - 1] ?? 0;
				row[j] = up >= left ? up : left;
			}
		}
	}

	// Backtrack to build raw segments
	const raw: WordDiffSegment[] = [];
	let i = m;
	let j = n;
	while (i > 0 || j > 0) {
		if (i > 0 && j > 0 && oldTokens[i - 1] === newTokens[j - 1]) {
			raw.push({ type: "equal", text: oldTokens[i - 1]! });
			i--;
			j--;
		} else if (j > 0 && (i === 0 || (dp[i]![j - 1] ?? 0) >= (dp[i - 1]![j] ?? 0))) {
			raw.push({ type: "add", text: newTokens[j - 1]! });
			j--;
		} else if (i > 0) {
			raw.push({ type: "del", text: oldTokens[i - 1]! });
			i--;
		}
	}
	raw.reverse();

	// Coalesce adjacent segments of the same type
	const segments: WordDiffSegment[] = [];
	for (const seg of raw) {
		const last = segments[segments.length - 1];
		if (last && last.type === seg.type) {
			last.text += seg.text;
		} else {
			segments.push({ ...seg });
		}
	}

	const countLines = (type: "add" | "del"): number => {
		let total = 0;
		for (const s of segments) {
			if (s.type === type) {
				total += s.text.split("\n").length;
			}
		}
		return total;
	};

	const additions = segments.some((s) => s.type === "add") ? countLines("add") : 0;
	const deletions = segments.some((s) => s.type === "del") ? countLines("del") : 0;

	return { segments, additions, deletions };
}

/**
 * Extract file path and before/after text from a CLI tool call's JSON input
 * when the tool represents a file edit or write operation.
 */
export function extractEditDiffFromTool(toolName: string, inputJson?: string): ExtractedEditDiff | null {
	if (!inputJson) return null;
	const lower = toolName.toLowerCase();
	const isEditLike =
		lower === "edit" ||
		lower === "write" ||
		lower === "multiedit" ||
		lower === "str_replace_editor" ||
		lower === "replace_file_content" ||
		lower === "write_to_file";
	if (!isEditLike) return null;

	try {
		const parsed = JSON.parse(inputJson) as Record<string, unknown>;
		const filePath =
			(typeof parsed.file_path === "string" && parsed.file_path) ||
			(typeof parsed.path === "string" && parsed.path) ||
			(typeof parsed.target_file === "string" && parsed.target_file) ||
			(typeof parsed.TargetFile === "string" && parsed.TargetFile) ||
			"";
		if (!filePath) return null;

		if (typeof parsed.old_string === "string" || typeof parsed.new_string === "string") {
			return {
				filePath,
				oldText: typeof parsed.old_string === "string" ? parsed.old_string : "",
				newText: typeof parsed.new_string === "string" ? parsed.new_string : "",
			};
		}

		if (typeof parsed.old_str === "string" || typeof parsed.new_str === "string") {
			return {
				filePath,
				oldText: typeof parsed.old_str === "string" ? parsed.old_str : "",
				newText: typeof parsed.new_str === "string" ? parsed.new_str : "",
			};
		}

		if (Array.isArray(parsed.edits) && parsed.edits.length > 0) {
			const oldParts: string[] = [];
			const newParts: string[] = [];
			for (const e of parsed.edits) {
				if (e && typeof e === "object") {
					const rec = e as Record<string, unknown>;
					if (typeof rec.old_string === "string") oldParts.push(rec.old_string);
					if (typeof rec.new_string === "string") newParts.push(rec.new_string);
				}
			}
			return {
				filePath,
				oldText: oldParts.join("\n---\n"),
				newText: newParts.join("\n---\n"),
			};
		}

		if (typeof parsed.content === "string") {
			return {
				filePath,
				oldText: "",
				newText: parsed.content,
				isNewFile: true,
			};
		}
	} catch {
		return null;
	}

	return null;
}
