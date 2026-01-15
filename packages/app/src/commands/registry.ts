import { useCallback, useMemo } from "react";
import type { Command, RouteContext, Shortcut } from "./types";
import { useCommandContext } from "./context";

// Import command groups
import { globalCommands } from "./groups/global";
import { chatCommands } from "./groups/chat";
import { taskCommands } from "./groups/tasks";
import { habitCommands } from "./groups/habits";
import { scheduleCommands } from "./groups/schedules";

// All commands registered here
const allCommands: Command[] = [
  ...globalCommands,
  ...chatCommands,
  ...taskCommands,
  ...habitCommands,
  ...scheduleCommands,
];

// Helper to serialize a shortcut for comparison
export function serializeShortcut(shortcut: Shortcut): string {
  const parts: string[] = [];
  if (shortcut.meta) parts.push("meta");
  if (shortcut.shift) parts.push("shift");
  if (shortcut.alt) parts.push("alt");
  parts.push(shortcut.key.toLowerCase());
  return parts.join("+");
}

// Validate commands on startup (dev only)
if (process.env.NODE_ENV === "development") {
  validateCommands(allCommands);
}

function validateCommands(commands: Command[]) {
  const ids = new Set<string>();
  const shortcuts = new Map<string, string>();

  const validate = (cmds: Command[]) => {
    for (const cmd of cmds) {
      // Check for duplicate IDs
      if (ids.has(cmd.id)) {
        console.error(`[Commands] Duplicate command ID: ${cmd.id}`);
      }
      ids.add(cmd.id);

      // Check for shortcut conflicts within same context
      if (cmd.shortcut) {
        const shortcutKey = serializeShortcut(cmd.shortcut);
        const contexts = cmd.contexts ?? ["global"];

        for (const ctx of contexts) {
          const key = `${ctx}:${shortcutKey}`;
          if (shortcuts.has(key)) {
            console.warn(
              `[Commands] Shortcut conflict: ${shortcutKey} in ${ctx} ` +
                `(${shortcuts.get(key)} vs ${cmd.id})`
            );
          }
          shortcuts.set(key, cmd.id);
        }
      }

      // Validate sub-commands
      if (cmd.subCommands) {
        validate(cmd.subCommands);
      }
    }
  };

  validate(commands);
}

/**
 * Get all registered commands
 */
export function getAllCommands(): Command[] {
  return allCommands;
}

/**
 * Get a command by its ID
 */
export function getCommandById(id: string): Command | undefined {
  const findCommand = (cmds: Command[]): Command | undefined => {
    for (const cmd of cmds) {
      if (cmd.id === id) return cmd;
      if (cmd.subCommands) {
        const found = findCommand(cmd.subCommands);
        if (found) return found;
      }
    }
    return undefined;
  };
  return findCommand(allCommands);
}

/**
 * Get commands available in the given contexts
 */
export function getAvailableCommands(contexts: RouteContext[]): Command[] {
  return allCommands.filter((cmd) => {
    // Commands without explicit contexts are available everywhere (global)
    if (!cmd.contexts || cmd.contexts.length === 0) {
      return true;
    }
    // Check if any of the command's contexts match the current contexts
    return cmd.contexts.some((ctx) => contexts.includes(ctx));
  });
}

/**
 * Get all commands that have keyboard shortcuts
 */
export function getCommandsWithShortcuts(): Command[] {
  const result: Command[] = [];

  const collect = (cmds: Command[]) => {
    for (const cmd of cmds) {
      if (cmd.shortcut) {
        result.push(cmd);
      }
      if (cmd.subCommands) {
        collect(cmd.subCommands);
      }
    }
  };

  collect(allCommands);
  return result;
}

/**
 * Find a command by its keyboard shortcut in the given contexts.
 * Contextual commands take priority over global commands.
 */
export function findCommandByShortcut(
  shortcut: Shortcut,
  contexts: RouteContext[]
): Command | undefined {
  const shortcutKey = serializeShortcut(shortcut);

  // Collect all matching commands
  const matches: Command[] = [];

  const collectMatches = (cmds: Command[]) => {
    for (const cmd of cmds) {
      if (cmd.shortcut && serializeShortcut(cmd.shortcut) === shortcutKey) {
        // Check if command is available in current context
        const cmdContexts = cmd.contexts ?? ["global"];
        if (
          cmdContexts.includes("global") ||
          cmdContexts.some((ctx) => contexts.includes(ctx))
        ) {
          matches.push(cmd);
        }
      }
      // Check sub-commands
      if (cmd.subCommands) {
        collectMatches(cmd.subCommands);
      }
    }
  };

  collectMatches(allCommands);

  if (matches.length === 0) return undefined;
  if (matches.length === 1) return matches[0];

  // Multiple matches - prioritize contextual over global
  // Sort by specificity: commands with specific contexts first, global last
  matches.sort((a, b) => {
    const aIsGlobal = !a.contexts || a.contexts.length === 0;
    const bIsGlobal = !b.contexts || b.contexts.length === 0;

    if (aIsGlobal && !bIsGlobal) return 1;  // b (contextual) comes first
    if (!aIsGlobal && bIsGlobal) return -1; // a (contextual) comes first

    // Both contextual or both global - prefer higher priority
    return (b.priority ?? 0) - (a.priority ?? 0);
  });

  return matches[0];
}

/**
 * Hook to access commands with execution context
 */
export function useCommands() {
  const { contexts, getExecuteContext } = useCommandContext();

  const getAvailable = useCallback(() => {
    return getAvailableCommands(contexts);
  }, [contexts]);

  const executeCommand = useCallback(
    async (commandId: string) => {
      const command = getCommandById(commandId);
      if (!command) {
        console.warn(`[Commands] Command not found: ${commandId}`);
        return;
      }

      const ctx = getExecuteContext();
      await command.execute(ctx);
    },
    [getExecuteContext]
  );

  const findByShortcut = useCallback(
    (shortcut: Shortcut) => {
      return findCommandByShortcut(shortcut, contexts);
    },
    [contexts]
  );

  return useMemo(
    () => ({
      getAllCommands,
      getAvailableCommands: getAvailable,
      getCommandById,
      findByShortcut,
      executeCommand,
    }),
    [getAvailable, findByShortcut, executeCommand]
  );
}
