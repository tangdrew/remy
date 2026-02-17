import { test, expect, describe } from "bun:test";
import {
	parsePlanProgress,
	getPlanMarkdown,
	hasQuestionsSection,
	getQuestionsSection,
} from "./plan-markdown";
import type { ThreadPlan, MarkdownPlan } from "@/types/thread";
import { isMarkdownPlan, isLegacyPlan } from "@/types/thread";

describe("parsePlanProgress", () => {
	test("empty string returns zero progress", () => {
		const result = parsePlanProgress("");
		expect(result.total).toBe(0);
		expect(result.completed).toBe(0);
		expect(result.items).toEqual([]);
	});

	test("no checkboxes returns zero progress", () => {
		const result = parsePlanProgress("Some text\nAnother line\n- A list item");
		expect(result.total).toBe(0);
		expect(result.completed).toBe(0);
	});

	test("all unchecked checkboxes", () => {
		const md = "- [ ] Step one\n- [ ] Step two\n- [ ] Step three";
		const result = parsePlanProgress(md);
		expect(result.total).toBe(3);
		expect(result.completed).toBe(0);
		expect(result.items).toEqual([
			{ text: "Step one", checked: false, line: 0 },
			{ text: "Step two", checked: false, line: 1 },
			{ text: "Step three", checked: false, line: 2 },
		]);
	});

	test("all checked checkboxes", () => {
		const md = "- [x] Done one\n- [x] Done two";
		const result = parsePlanProgress(md);
		expect(result.total).toBe(2);
		expect(result.completed).toBe(2);
	});

	test("mixed checkboxes", () => {
		const md = "- [x] Done\n- [ ] Pending\n- [X] Also done\n- [ ] Another pending";
		const result = parsePlanProgress(md);
		expect(result.total).toBe(4);
		expect(result.completed).toBe(2);
		expect(result.items[0].checked).toBe(true);
		expect(result.items[1].checked).toBe(false);
		expect(result.items[2].checked).toBe(true);
		expect(result.items[3].checked).toBe(false);
	});

	test("indented checkboxes (nested lists)", () => {
		const md = "- [ ] Top level\n  - [ ] Nested item\n    - [x] Deep nested";
		const result = parsePlanProgress(md);
		expect(result.total).toBe(3);
		expect(result.completed).toBe(1);
	});

	test("checkboxes with other content", () => {
		const md = "# Plan\n\n- [ ] First step\n\nSome text\n\n- [x] Second step\n\n## Questions\n\n- Why?";
		const result = parsePlanProgress(md);
		expect(result.total).toBe(2);
		expect(result.completed).toBe(1);
	});
});

describe("getPlanMarkdown", () => {
	test("returns markdown from MarkdownPlan", () => {
		const plan: MarkdownPlan = { markdown: "- [ ] Do something" };
		expect(getPlanMarkdown(plan)).toBe("- [ ] Do something");
	});

	test("converts legacy ThreadPlan to markdown", () => {
		const plan: ThreadPlan = {
			steps: [
				{ id: "step-1", title: "First step", status: "completed" },
				{ id: "step-2", title: "Second step", description: "with details", status: "pending" },
			],
			confidence: "high",
		};
		const result = getPlanMarkdown(plan);
		expect(result).toContain("- [x] First step");
		expect(result).toContain("- [ ] Second step: with details");
	});

	test("converts legacy plan with questions", () => {
		const plan: ThreadPlan = {
			steps: [{ id: "step-1", title: "Do it", status: "pending" }],
			confidence: "low",
			questions: ["What format?", "What scope?"],
		};
		const result = getPlanMarkdown(plan);
		expect(result).toContain("- [ ] Do it");
		expect(result).toContain("## Questions");
		expect(result).toContain("- What format?");
		expect(result).toContain("- What scope?");
	});
});

describe("hasQuestionsSection", () => {
	test("returns false for no questions", () => {
		expect(hasQuestionsSection("- [ ] Step one")).toBe(false);
	});

	test("returns true when ## Questions heading present", () => {
		expect(hasQuestionsSection("- [ ] Step\n\n## Questions\n\n- Why?")).toBe(true);
	});

	test("case-sensitive match", () => {
		expect(hasQuestionsSection("## questions")).toBe(false);
	});
});

describe("getQuestionsSection", () => {
	test("returns null for no questions", () => {
		expect(getQuestionsSection("- [ ] Step one")).toBeNull();
	});

	test("extracts questions content", () => {
		const md = "- [ ] Step\n\n## Questions\n\n- Why?\n- How?";
		const result = getQuestionsSection(md);
		expect(result).toBe("- Why?\n- How?");
	});

	test("returns null for empty questions section", () => {
		const md = "- [ ] Step\n\n## Questions\n\n";
		const result = getQuestionsSection(md);
		expect(result).toBeNull();
	});
});

describe("type guards", () => {
	test("isMarkdownPlan identifies markdown plans", () => {
		expect(isMarkdownPlan({ markdown: "hello" })).toBe(true);
		expect(isMarkdownPlan({ steps: [], confidence: "high" })).toBe(false);
	});

	test("isLegacyPlan identifies legacy plans", () => {
		expect(isLegacyPlan({ steps: [], confidence: "high" })).toBe(true);
		expect(isLegacyPlan({ markdown: "hello" })).toBe(false);
	});
});
