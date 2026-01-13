/**
 * Global keyboard shortcuts hook
 * Provides centralized keyboard shortcut management
 */

import { useEffect } from "react";

interface KeyboardShortcutCallbacks {
	onCommandPalette?: () => void;
	// Add more shortcuts as needed in the future
}

/**
 * Hook to register global keyboard shortcuts
 * @param callbacks - Object containing callback functions for each shortcut
 *
 * Current shortcuts:
 * - Cmd+K / Ctrl+K: Open command palette
 */
export function useKeyboardShortcuts(callbacks: KeyboardShortcutCallbacks) {
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			// Cmd+K / Ctrl+K - Command Palette
			if ((event.metaKey || event.ctrlKey) && event.key === "k") {
				event.preventDefault();
				callbacks.onCommandPalette?.();
				return;
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [callbacks]);
}
