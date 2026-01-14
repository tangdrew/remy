/**
 * Global keyboard shortcuts hook
 * Provides centralized keyboard shortcut management
 */

import { useEffect } from "react";

interface KeyboardShortcutCallbacks {
	onCommandPalette?: () => void;
	onQuickCapture?: () => void;
	onToday?: () => void;
	onInbox?: () => void;
}

/**
 * Hook to register global keyboard shortcuts
 * @param callbacks - Object containing callback functions for each shortcut
 *
 * Current shortcuts:
 * - Cmd+K / Ctrl+K: Open command palette
 * - Cmd+N / Ctrl+N: Quick capture (new task)
 * - Cmd+T / Ctrl+T: Navigate to today view
 * - Cmd+I / Ctrl+I: Navigate to inbox
 */
export function useKeyboardShortcuts(callbacks: KeyboardShortcutCallbacks) {
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			// Use metaKey for Mac (Cmd), ctrlKey for Windows/Linux
			const modKey = event.metaKey || event.ctrlKey;

			// Cmd+K / Ctrl+K - Command Palette
			if (modKey && event.key === "k") {
				event.preventDefault();
				callbacks.onCommandPalette?.();
				return;
			}

			// Cmd+N / Ctrl+N - Quick Capture
			if (modKey && event.key === "n") {
				event.preventDefault();
				callbacks.onQuickCapture?.();
				return;
			}

			// Cmd+T / Ctrl+T - Today View
			if (modKey && event.key === "t") {
				event.preventDefault();
				callbacks.onToday?.();
				return;
			}

			// Cmd+I / Ctrl+I - Inbox
			if (modKey && event.key === "i") {
				event.preventDefault();
				callbacks.onInbox?.();
				return;
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [callbacks]);
}
