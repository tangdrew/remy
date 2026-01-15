import { useEffect, useCallback, useRef } from "react";
import type { Shortcut } from "./types";
import { useCommands } from "./registry";
import { useCommandContext } from "./context";

// Timeout for G-prefix sequences (ms)
const SEQUENCE_TIMEOUT = 1500;

// Input types that are NOT text inputs (buttons, checkboxes, etc.)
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

/**
 * Check if an element or any of its ancestors is contentEditable
 */
function isInContentEditable(element: HTMLElement | null): boolean {
  let current = element;
  while (current) {
    if (current.isContentEditable) return true;
    current = current.parentElement;
  }
  return false;
}

/**
 * Check if the event target is a text input element
 *
 * This follows Linear's approach:
 * - Check for textarea elements
 * - Check for text-like input elements (excluding buttons, checkboxes, etc.)
 * - Check for contentEditable elements (including ancestors)
 * - Check for ARIA textbox/searchbox roles
 * - Also check document.activeElement as fallback
 */
function isTextInput(target: EventTarget | null): boolean {
  // Check the event target
  if (target instanceof HTMLElement) {
    if (isTextInputElement(target)) return true;
  }

  // Also check activeElement (in case target differs)
  const activeElement = document.activeElement;
  if (activeElement instanceof HTMLElement) {
    if (isTextInputElement(activeElement)) return true;
  }

  return false;
}

/**
 * Check if a specific element is a text input
 */
function isTextInputElement(element: HTMLElement): boolean {
  const tagName = element.tagName.toLowerCase();

  // Textarea is always a text input
  if (tagName === "textarea") return true;

  // For input elements, check the type
  if (tagName === "input") {
    const inputType = (element as HTMLInputElement).type?.toLowerCase() || "text";
    // If it's not in the non-text list, it's a text input
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }

  // Check for contentEditable (including ancestors)
  if (isInContentEditable(element)) return true;

  // Check for ARIA roles that indicate text input
  const role = element.getAttribute("role")?.toLowerCase();
  if (role === "textbox" || role === "searchbox" || role === "combobox") {
    return true;
  }

  // Check for common text input component patterns
  // Some libraries use data attributes to mark editable areas
  if (element.dataset.slateEditor !== undefined) return true; // Slate.js
  if (element.classList.contains("ProseMirror")) return true; // ProseMirror/TipTap
  if (element.classList.contains("cm-content")) return true; // CodeMirror

  return false;
}

/**
 * Convert a keyboard event to a Shortcut object
 */
function eventToShortcut(event: KeyboardEvent): Shortcut {
  return {
    key: event.key.toLowerCase(),
    meta: event.metaKey || event.ctrlKey, // Cmd on Mac, Ctrl on Windows
    shift: event.shiftKey,
    alt: event.altKey,
  };
}

/**
 * Check if a shortcut requires modifier keys
 */
function requiresModifier(shortcut: Shortcut): boolean {
  return Boolean(shortcut.meta || shortcut.shift || shortcut.alt);
}

/**
 * Hook to register global keyboard shortcut listener
 */
export function useKeyboardShortcuts() {
  const { findByShortcut, executeCommand } = useCommands();
  const { activeModal, closeModal } = useCommandContext();

  // Track pending prefix for G-style sequences
  const pendingPrefixRef = useRef<string | null>(null);
  const pendingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingPrefix = useCallback(() => {
    pendingPrefixRef.current = null;
    if (pendingTimeoutRef.current) {
      clearTimeout(pendingTimeoutRef.current);
      pendingTimeoutRef.current = null;
    }
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      // Handle Escape to close modals
      if (event.key === "Escape") {
        if (activeModal) {
          event.preventDefault();
          closeModal();
        }
        clearPendingPrefix();
        return;
      }

      // Convert event to shortcut format
      const shortcut = eventToShortcut(event);

      // For single-key shortcuts (no modifiers), skip if in text input
      if (!requiresModifier(shortcut) && isTextInput(event.target)) {
        clearPendingPrefix();
        return;
      }

      // Check if we have a pending prefix (e.g., "g" was pressed)
      if (pendingPrefixRef.current) {
        const sequenceKey = `${pendingPrefixRef.current} ${shortcut.key}`;
        const sequenceShortcut: Shortcut = { key: sequenceKey };

        // Clear the pending prefix
        clearPendingPrefix();

        // Try to find a command matching the sequence
        const command = findByShortcut(sequenceShortcut);
        if (command) {
          event.preventDefault();
          event.stopPropagation();
          executeCommand(command.id);
          return;
        }
        // If no sequence match, fall through to try single key
      }

      // Check if this key starts a sequence (currently just "g")
      if (shortcut.key === "g" && !requiresModifier(shortcut)) {
        event.preventDefault();
        pendingPrefixRef.current = "g";

        // Set timeout to clear prefix if no second key pressed
        pendingTimeoutRef.current = setTimeout(() => {
          pendingPrefixRef.current = null;
        }, SEQUENCE_TIMEOUT);
        return;
      }

      // Find matching command for single shortcut
      const command = findByShortcut(shortcut);

      if (command) {
        // Prevent default browser behavior for recognized shortcuts
        event.preventDefault();
        event.stopPropagation();

        // Execute the command
        executeCommand(command.id);
      }
    },
    [findByShortcut, executeCommand, activeModal, closeModal, clearPendingPrefix]
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      clearPendingPrefix();
    };
  }, [handleKeyDown, clearPendingPrefix]);
}

/**
 * Format a shortcut for display
 */
export function formatShortcut(shortcut: Shortcut): string {
  if (shortcut.display) return shortcut.display;

  const parts: string[] = [];
  if (shortcut.meta) parts.push("⌘");
  if (shortcut.shift) parts.push("⇧");
  if (shortcut.alt) parts.push("⌥");

  // Format special keys
  const key = shortcut.key.toLowerCase();
  switch (key) {
    case "enter":
      parts.push("↵");
      break;
    case "backspace":
      parts.push("⌫");
      break;
    case "escape":
      parts.push("Esc");
      break;
    case "arrowup":
      parts.push("↑");
      break;
    case "arrowdown":
      parts.push("↓");
      break;
    case "arrowleft":
      parts.push("←");
      break;
    case "arrowright":
      parts.push("→");
      break;
    case " ":
      parts.push("Space");
      break;
    default:
      parts.push(key.toUpperCase());
  }

  return parts.join("");
}

/**
 * Format a single key for display
 */
function formatKey(key: string): string {
  switch (key.toLowerCase()) {
    case "enter":
      return "↵";
    case "backspace":
      return "⌫";
    case "escape":
      return "Esc";
    case "arrowup":
      return "↑";
    case "arrowdown":
      return "↓";
    case "arrowleft":
      return "←";
    case "arrowright":
      return "→";
    case " ":
      return "Space";
    default:
      return key.toUpperCase();
  }
}

/**
 * Get individual shortcut parts for rendering
 */
export function getShortcutParts(shortcut: Shortcut): string[] {
  if (shortcut.display) {
    // Split display string by spaces for sequence shortcuts like "G T"
    return shortcut.display.split(" ");
  }

  const parts: string[] = [];
  if (shortcut.meta) parts.push("⌘");
  if (shortcut.shift) parts.push("⇧");
  if (shortcut.alt) parts.push("⌥");

  // Check if it's a sequence shortcut (e.g., "g t")
  if (shortcut.key.includes(" ")) {
    const keys = shortcut.key.split(" ");
    parts.push(...keys.map(formatKey));
  } else {
    parts.push(formatKey(shortcut.key));
  }

  return parts;
}
