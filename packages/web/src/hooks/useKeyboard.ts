/**
 * useKeyboard Hook
 *
 * Global keyboard shortcuts and navigation for the Remy web client.
 * Handles Cmd/Ctrl combinations and vi-style navigation.
 */

import { useEffect, useCallback } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useThreads } from "./useThreads";

/**
 * Keyboard shortcut definition
 */
export interface KeyboardShortcut {
	key: string;
	modifiers?: {
		meta?: boolean; // Cmd on Mac
		ctrl?: boolean;
		shift?: boolean;
		alt?: boolean;
	};
	description: string;
	action: () => void;
}

/**
 * Options for useKeyboard hook
 */
export interface UseKeyboardOptions {
	/**
	 * Whether keyboard shortcuts are enabled
	 * @default true
	 */
	enabled?: boolean;

	/**
	 * Callback when a new thread should be created
	 */
	onNewThread?: () => void;

	/**
	 * Callback to show the shortcuts dialog
	 */
	onShowShortcuts?: () => void;
}

/**
 * Global keyboard shortcuts hook
 *
 * Provides keyboard navigation and shortcuts:
 * - Cmd+N / Ctrl+N: New thread
 * - Cmd+/ / Ctrl+/: Show shortcuts
 * - j: Next thread in list
 * - k: Previous thread in list
 * - Escape: Close dialogs (handled by Radix UI, but can be extended)
 *
 * @example
 * ```tsx
 * function App() {
 *   const [showShortcuts, setShowShortcuts] = useState(false)
 *
 *   useKeyboard({
 *     onNewThread: handleCreateThread,
 *     onShowShortcuts: () => setShowShortcuts(true)
 *   })
 *
 *   return (
 *     <>
 *       <MainApp />
 *       {showShortcuts && <KeyboardShortcuts onClose={() => setShowShortcuts(false)} />}
 *     </>
 *   )
 * }
 * ```
 */
export function useKeyboard(options: UseKeyboardOptions = {}) {
	const { enabled = true, onNewThread, onShowShortcuts } = options;
	const navigate = useNavigate();
	const threads = useThreads();

	const handleKeyDown = useCallback(
		(event: KeyboardEvent) => {
			// Don't handle shortcuts when typing in input fields
			const target = event.target as HTMLElement;
			const isInput =
				target.tagName === "INPUT" ||
				target.tagName === "TEXTAREA" ||
				target.isContentEditable;

			// Check for modifier-based shortcuts (these work even in input fields)
			const isMod = event.metaKey || event.ctrlKey;

			// Cmd/Ctrl + N: New thread
			if (isMod && event.key === "n") {
				event.preventDefault();
				onNewThread?.();
				return;
			}

			// Cmd/Ctrl + /: Show shortcuts
			if (isMod && event.key === "/") {
				event.preventDefault();
				onShowShortcuts?.();
				return;
			}

			// Don't handle navigation shortcuts in input fields
			if (isInput) {
				return;
			}

			// Get current thread ID from URL
			const path = window.location.pathname;
			const threadIdMatch = path.match(/\/threads\/([^/]+)/);
			const currentThreadId = threadIdMatch?.[1];

			// Find current thread index
			const currentIndex = currentThreadId
				? threads.findIndex((t) => t.id === currentThreadId)
				: -1;

			// j: Next thread
			if (event.key === "j" && threads.length > 0) {
				event.preventDefault();
				const nextIndex =
					currentIndex >= 0 && currentIndex < threads.length - 1
						? currentIndex + 1
						: 0;
				const nextThread = threads[nextIndex];
				if (nextThread) {
					navigate({
						to: "/threads/$threadId",
						params: { threadId: nextThread.id },
					});
				}
				return;
			}

			// k: Previous thread
			if (event.key === "k" && threads.length > 0) {
				event.preventDefault();
				const prevIndex =
					currentIndex > 0 ? currentIndex - 1 : threads.length - 1;
				const prevThread = threads[prevIndex];
				if (prevThread) {
					navigate({
						to: "/threads/$threadId",
						params: { threadId: prevThread.id },
					});
				}
				return;
			}

			// Future: Cmd+K for command palette
			// if (isMod && event.key === 'k') {
			//   event.preventDefault()
			//   onShowCommandPalette?.()
			//   return
			// }
		},
		[navigate, threads, onNewThread, onShowShortcuts]
	);

	useEffect(() => {
		if (!enabled) {
			return;
		}

		window.addEventListener("keydown", handleKeyDown);

		return () => {
			window.removeEventListener("keydown", handleKeyDown);
		};
	}, [enabled, handleKeyDown]);
}

/**
 * Hook to provide shortcut metadata for display
 */
export function useKeyboardShortcuts(): KeyboardShortcut[] {
	// Detect platform for display
	const isMac =
		typeof navigator !== "undefined" &&
		navigator.platform.toLowerCase().includes("mac");
	const modKey = isMac ? "⌘" : "Ctrl";

	return [
		{
			key: "n",
			modifiers: { meta: true },
			description: `${modKey}+N: Create new thread`,
			action: () => {}, // Action is handled by useKeyboard
		},
		{
			key: "/",
			modifiers: { meta: true },
			description: `${modKey}+/: Show keyboard shortcuts`,
			action: () => {},
		},
		{
			key: "j",
			description: "j: Navigate to next thread",
			action: () => {},
		},
		{
			key: "k",
			description: "k: Navigate to previous thread",
			action: () => {},
		},
		{
			key: "Escape",
			description: "Esc: Close dialogs and modals",
			action: () => {},
		},
		// Future shortcuts (commented out for now)
		// {
		//   key: 'k',
		//   modifiers: { meta: true },
		//   description: `${modKey}+K: Open command palette`,
		//   action: () => {}
		// }
	];
}

/**
 * Get display string for modifier key based on platform
 */
export function getModifierKey(): string {
	if (typeof navigator === "undefined") {
		return "Ctrl";
	}
	return navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl";
}

/**
 * Format a keyboard shortcut for display
 *
 * @example
 * formatShortcut({ key: 'n', modifiers: { meta: true } }) => '⌘+N' (on Mac)
 */
export function formatShortcut(shortcut: Pick<KeyboardShortcut, "key" | "modifiers">): string {
	const modKey = getModifierKey();
	const parts: string[] = [];

	if (shortcut.modifiers?.meta) {
		parts.push(modKey);
	}
	if (shortcut.modifiers?.ctrl && !shortcut.modifiers?.meta) {
		parts.push("Ctrl");
	}
	if (shortcut.modifiers?.shift) {
		parts.push("Shift");
	}
	if (shortcut.modifiers?.alt) {
		parts.push("Alt");
	}

	parts.push(shortcut.key.toUpperCase());

	return parts.join("+");
}
