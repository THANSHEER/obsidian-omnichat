import { describe, it, expect } from "vitest";
import { computeWordDiff, extractEditDiffFromTool } from "../utils/wordDiff";

describe("wordDiff", () => {
	it("computes word-level additions and deletions", () => {
		const res = computeWordDiff("hello old world", "hello new world");
		expect(res.additions).toBe(1);
		expect(res.deletions).toBe(1);
		expect(res.segments.some((s) => s.type === "del" && s.text.includes("old"))).toBe(true);
		expect(res.segments.some((s) => s.type === "add" && s.text.includes("new"))).toBe(true);
		expect(res.segments.some((s) => s.type === "equal" && s.text.includes("hello"))).toBe(true);
	});

	it("handles identical text with zero additions and deletions", () => {
		const res = computeWordDiff("same text", "same text");
		expect(res.additions).toBe(0);
		expect(res.deletions).toBe(0);
		expect(res.segments).toEqual([{ type: "equal", text: "same text" }]);
	});

	it("extracts Edit tool diff inputs", () => {
		const input = JSON.stringify({
			file_path: "notes/todo.md",
			old_string: "- [ ] Buy milk",
			new_string: "- [x] Buy milk",
		});
		const extracted = extractEditDiffFromTool("Edit", input);
		expect(extracted).toEqual({
			filePath: "notes/todo.md",
			oldText: "- [ ] Buy milk",
			newText: "- [x] Buy milk",
		});
	});

	it("extracts Write tool content as new file diff", () => {
		const input = JSON.stringify({
			file_path: "notes/new.md",
			content: "# New Note\nHello",
		});
		const extracted = extractEditDiffFromTool("Write", input);
		expect(extracted).toEqual({
			filePath: "notes/new.md",
			oldText: "",
			newText: "# New Note\nHello",
			isNewFile: true,
		});
	});

	it("returns null for non-edit tools", () => {
		expect(extractEditDiffFromTool("Bash", JSON.stringify({ command: "ls" }))).toBeNull();
	});
});
