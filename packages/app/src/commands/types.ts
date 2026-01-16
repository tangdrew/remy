import type { LucideIcon } from "lucide-react";

/**
 * Route contexts determine where commands are available.
 * Uses hierarchical naming: 'section' or 'section:subsection'
 */
export type RouteContext =
  | "global" // Available everywhere
  | "chat" // /chat/*
  | "chat:thread" // /chat/$threadId (specific thread open)
  | "tasks" // /tasks/*
  | "tasks:today" // /tasks/today
  | "tasks:inbox" // /tasks/inbox
  | "tasks:selected" // When task(s) selected
  | "habits" // /habits/*
  | "habits:selected" // When habit(s) selected
  | "schedules" // /schedules/*
  | "schedules:detail" // /schedules/$scheduleId
  | "files" // /files/*
  | "settings"; // /settings/*

export type CommandGroup =
  | "navigation" // Go to X
  | "actions" // Do something to current item
  | "create" // Create new item
  | "view" // Change view/display
  | "selection" // Actions on selected items
  | "help"; // Help and documentation

export interface Command {
  /** Unique identifier, namespaced by feature: 'tasks:create', 'chat:archive' */
  id: string;

  /** Display label in palette and tooltips */
  label: string;

  /** Alternative search terms: ['done', 'finish'] for 'Complete' */
  keywords?: string[];

  /** Keyboard shortcut to display and register */
  shortcut?: Shortcut;

  /** Icon to display in palette */
  icon?: LucideIcon;

  /** Where this command is available. Omit for global. */
  contexts?: RouteContext[];

  /** Grouping in palette */
  group: CommandGroup;

  /** Priority for sorting within group (higher = first) */
  priority?: number;

  /** Whether to show in palette (false for shortcut-only commands) */
  showInPalette?: boolean;

  /** Sub-commands for nested palettes */
  subCommands?: Command[];

  /** Execute the command */
  execute: (ctx: ExecuteContext) => void | Promise<void>;
}

export interface Shortcut {
  /** The key to press (lowercase) */
  key: string;

  /** Modifier keys required */
  meta?: boolean; // Cmd on Mac, Ctrl on Windows
  shift?: boolean;
  alt?: boolean;

  /** Display override (e.g., '⌘K' instead of auto-generated) */
  display?: string;
}

export interface ExecuteContext {
  /** Current route context */
  route: RouteContext[];

  /** Route params (e.g., { threadId: 'abc' }) */
  params: Record<string, string>;

  /** Search params (e.g., { view: 'today' }) */
  search: Record<string, unknown>;

  /** Selected item IDs (for bulk operations) */
  selectedIds: string[];

  /** Type of selected items */
  selectionType?: "task" | "thread" | "habit" | "schedule";

  /** Navigation function */
  navigate: (opts: { to: string; params?: Record<string, string>; search?: Record<string, unknown> }) => void;

  /** Open a modal by name */
  openModal: (name: ModalName) => void;

  /** Close current modal */
  closeModal: () => void;

  /** Toggle sidebar visibility */
  toggleSidebar?: () => void;
}

export type ModalName =
  | "command-palette"
  | "quick-capture"
  | "keyboard-shortcuts"
  | "task-detail"
  | "habit-detail";
