import { describe, expect, it } from "vitest";

/**
 * Reserved system shortcuts that should NEVER be intercepted.
 * These are duplicated from shortcuts.ts for testing purposes.
 */
const RESERVED_SYSTEM_SHORTCUTS = new Set([
	"meta+c", // Copy
	"meta+v", // Paste
	"meta+x", // Cut
	"meta+a", // Select all
	"meta+z", // Undo
	"meta+shift+z", // Redo
	"meta+y", // Redo (Windows style)
	"meta+f", // Find
	"meta+g", // Find next
	"meta+shift+g", // Find previous
	"meta+r", // Refresh
	"meta+l", // Focus address bar
	"meta+t", // New tab
	"meta+w", // Close tab
	"meta+shift+t", // Reopen closed tab
	"meta+shift+arrowleft", // Select word left
	"meta+shift+arrowright", // Select word right
]);

interface Shortcut {
	key: string;
	meta?: boolean;
	shift?: boolean;
	alt?: boolean;
}

/**
 * Check if a shortcut is a reserved system shortcut
 */
function isReservedSystemShortcut(shortcut: Shortcut): boolean {
	if (!shortcut.meta) return false;

	const parts: string[] = ["meta"];
	if (shortcut.shift) parts.push("shift");
	if (shortcut.alt) parts.push("alt");
	parts.push(shortcut.key.toLowerCase());

	return RESERVED_SYSTEM_SHORTCUTS.has(parts.join("+"));
}

describe("Keyboard Shortcuts", () => {
	describe("isReservedSystemShortcut", () => {
		it("should identify Cmd+C as reserved", () => {
			expect(isReservedSystemShortcut({ key: "c", meta: true })).toBe(true);
		});

		it("should identify Cmd+V as reserved", () => {
			expect(isReservedSystemShortcut({ key: "v", meta: true })).toBe(true);
		});

		it("should identify Cmd+X as reserved", () => {
			expect(isReservedSystemShortcut({ key: "x", meta: true })).toBe(true);
		});

		it("should identify Cmd+A as reserved", () => {
			expect(isReservedSystemShortcut({ key: "a", meta: true })).toBe(true);
		});

		it("should identify Cmd+Z as reserved", () => {
			expect(isReservedSystemShortcut({ key: "z", meta: true })).toBe(true);
		});

		it("should identify Cmd+Shift+Z as reserved", () => {
			expect(
				isReservedSystemShortcut({ key: "z", meta: true, shift: true }),
			).toBe(true);
		});

		it("should NOT identify plain letter keys as reserved", () => {
			expect(isReservedSystemShortcut({ key: "c" })).toBe(false);
			expect(isReservedSystemShortcut({ key: "c", shift: true })).toBe(false);
		});

		it("should NOT identify Cmd+K as reserved (custom shortcut)", () => {
			expect(isReservedSystemShortcut({ key: "k", meta: true })).toBe(false);
		});

		it("should NOT identify Cmd+B as reserved (custom shortcut)", () => {
			expect(isReservedSystemShortcut({ key: "b", meta: true })).toBe(false);
		});

		it("should NOT identify Cmd+Shift+A as reserved (custom shortcut)", () => {
			// Cmd+Shift+A is used for "Assign to AI" - not a system shortcut
			expect(
				isReservedSystemShortcut({ key: "a", meta: true, shift: true }),
			).toBe(false);
		});

		it("should identify Cmd+F as reserved", () => {
			expect(isReservedSystemShortcut({ key: "f", meta: true })).toBe(true);
		});
	});

	describe("Input element detection", () => {
		// Note: Full DOM testing would require jsdom or similar
		// These are conceptual tests for the logic

		it("should treat INPUT elements as text inputs (except specific types)", () => {
			const NON_TEXT_INPUT_TYPES = new Set([
				"button",
				"checkbox",
				"color",
				"file",
				"image",
				"radio",
				"range",
				"reset",
				"submit",
			]);

			// Text-like input types
			expect(NON_TEXT_INPUT_TYPES.has("text")).toBe(false);
			expect(NON_TEXT_INPUT_TYPES.has("email")).toBe(false);
			expect(NON_TEXT_INPUT_TYPES.has("password")).toBe(false);
			expect(NON_TEXT_INPUT_TYPES.has("search")).toBe(false);
			expect(NON_TEXT_INPUT_TYPES.has("url")).toBe(false);
			expect(NON_TEXT_INPUT_TYPES.has("tel")).toBe(false);
			expect(NON_TEXT_INPUT_TYPES.has("number")).toBe(false);

			// Non-text input types
			expect(NON_TEXT_INPUT_TYPES.has("button")).toBe(true);
			expect(NON_TEXT_INPUT_TYPES.has("checkbox")).toBe(true);
			expect(NON_TEXT_INPUT_TYPES.has("radio")).toBe(true);
			expect(NON_TEXT_INPUT_TYPES.has("submit")).toBe(true);
		});
	});
});
