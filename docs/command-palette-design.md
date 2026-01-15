# Command Palette & Keyboard Shortcuts - Design Document

## Overview

A Linear-inspired command palette and keyboard shortcut system for the Remy app with contextual awareness, comprehensive discoverability, and extensible architecture.

**Key Design Decisions:**

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Palette trigger | `Cmd+K` | Industry standard (Linear, Slack, Notion) |
| Navigation | Via palette only | No G-prefix shortcuts; simpler UX |
| Context source | TanStack Router | Type-safe, reactive, already in use |
| Shortcut display | Tooltips + Help dialog | Linear pattern for discoverability |
| Architecture | Command registry | Extensible, testable, type-safe |
| Fuzzy matching | fuse.js | Popular, well-maintained, good defaults |
| Nested palettes | Yes | "Move to...", "Set priority..." sub-menus |
| Browser conflicts | Avoid critical shortcuts | Never override `Cmd+W`, `Cmd+Q`, etc. |

---

## Current State

**Existing implementation:**
- `CommandPalette.tsx` - Search-only across threads/tasks/habits
- `use-keyboard-shortcuts.ts` - 4 global shortcuts (`Cmd+K/N/T/I`)
- `QuickCaptureModal.tsx` - Task quick-add (`Cmd+N`)
- `Tooltip`, `Kbd` components - Ready to use

**Gaps to address:**
1. No contextual commands (same commands everywhere)
2. No action execution from palette (navigation only)
3. No help dialog or shortcut discoverability
4. No tooltips on buttons showing shortcuts
5. No fuzzy matching
6. No extensibility pattern for new features

---

## Architecture

### Command Registry Pattern

Central registry defining all commands with context requirements:

```typescript
// packages/app/src/commands/types.ts

import type { LucideIcon } from "lucide-react";

/**
 * Route contexts determine where commands are available.
 * Uses hierarchical naming: 'section' or 'section:subsection'
 */
export type RouteContext =
  | "global"              // Available everywhere
  | "chat"                // /chat/*
  | "chat:thread"         // /chat/$threadId (specific thread open)
  | "tasks"               // /tasks/*
  | "tasks:today"         // /tasks?view=today
  | "tasks:inbox"         // /tasks?view=inbox
  | "tasks:selected"      // When task(s) selected
  | "habits"              // /habits/*
  | "habits:selected"     // When habit(s) selected
  | "schedules"           // /schedules/*
  | "schedules:detail"    // /schedules/$scheduleId
  | "files"               // /files/*
  | "settings";           // /settings/*

export type CommandGroup =
  | "navigation"          // Go to X
  | "actions"             // Do something to current item
  | "create"              // Create new item
  | "view"                // Change view/display
  | "selection"           // Actions on selected items
  | "help";               // Help and documentation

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
  meta?: boolean;      // Cmd on Mac, Ctrl on Windows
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
  navigate: (opts: { to: string; search?: Record<string, unknown> }) => void;

  /** Open a modal by name */
  openModal: (name: ModalName) => void;

  /** Close current modal */
  closeModal: () => void;
}

export type ModalName =
  | "command-palette"
  | "quick-capture"
  | "keyboard-shortcuts"
  | "task-detail"
  | "habit-detail";
```

### File Structure

```
packages/app/src/commands/
├── types.ts              # Type definitions
├── registry.ts           # Command registry and lookup
├── context.ts            # React context provider and hooks
├── shortcuts.ts          # Keyboard shortcut handling
├── groups/
│   ├── global.ts         # Global commands (navigation, modals)
│   ├── chat.ts           # Chat/thread commands
│   ├── tasks.ts          # Task commands
│   ├── habits.ts         # Habit commands
│   └── schedules.ts      # Schedule commands
├── components/
│   ├── CommandPalette.tsx      # Main palette (refactored)
│   ├── KeyboardShortcutsDialog.tsx  # Help dialog
│   └── ShortcutTooltip.tsx     # Tooltip wrapper with shortcut
└── index.ts              # Public exports
```

---

## Browser Shortcut Conflict Policy

### Never Override (Browser-Critical)

| Shortcut | Browser Action | Status |
|----------|---------------|--------|
| `Cmd+W` | Close tab | **NEVER OVERRIDE** |
| `Cmd+Q` | Quit browser | **NEVER OVERRIDE** |
| `Cmd+Shift+W` | Close window | **NEVER OVERRIDE** |
| `Cmd+Tab` | Switch apps | **NEVER OVERRIDE** |
| `Cmd+L` | Focus address bar | **NEVER OVERRIDE** |
| `Cmd+R` | Refresh page | **AVOID** (unless in modal) |
| `Cmd+F` | Find in page | **AVOID** (use `/` instead) |

### Safe to Override (Common App Patterns)

| Shortcut | Browser Default | Our Usage | Notes |
|----------|-----------------|-----------|-------|
| `Cmd+K` | Varies | Command palette | Industry standard |
| `Cmd+N` | New window | Quick capture | Common pattern |
| `Cmd+,` | Settings (some) | Settings | Common pattern |
| `Cmd+B` | Bold (text) | Toggle sidebar | OK outside text input |
| `Cmd+/` | None | Keyboard help | Safe |

### Single-Key Shortcuts (Page-Specific)

These only work when not in a text input:

| Key | Action | Context |
|-----|--------|---------|
| `C` | Create new item | Anywhere |
| `X` | Complete/toggle | With selection |
| `E` | Archive/edit | With selection |
| `/` | Focus search | Anywhere |
| `?` | Open help | Anywhere |
| `Escape` | Close modal/deselect | Anywhere |

---

## Command Definitions

### Global Commands

```typescript
// packages/app/src/commands/groups/global.ts

export const globalCommands: Command[] = [
  // Navigation (accessed via Cmd+K palette)
  {
    id: "nav:chat",
    label: "Go to Chat",
    keywords: ["conversations", "messages", "threads"],
    icon: MessageSquare,
    group: "navigation",
    priority: 100,
    execute: ({ navigate }) => navigate({ to: "/chat" }),
  },
  {
    id: "nav:tasks",
    label: "Go to Tasks",
    keywords: ["todos", "todo"],
    icon: CheckSquare,
    group: "navigation",
    priority: 100,
    execute: ({ navigate }) => navigate({ to: "/tasks" }),
  },
  {
    id: "nav:tasks:today",
    label: "Go to Today",
    keywords: ["daily", "now"],
    icon: Calendar,
    group: "navigation",
    priority: 90,
    execute: ({ navigate }) => navigate({ to: "/tasks", search: { view: "today" } }),
  },
  {
    id: "nav:tasks:inbox",
    label: "Go to Inbox",
    keywords: ["capture", "unsorted"],
    icon: Inbox,
    group: "navigation",
    priority: 90,
    execute: ({ navigate }) => navigate({ to: "/tasks", search: { view: "inbox" } }),
  },
  {
    id: "nav:habits",
    label: "Go to Habits",
    keywords: ["tracking", "streaks"],
    icon: Activity,
    group: "navigation",
    priority: 80,
    execute: ({ navigate }) => navigate({ to: "/habits" }),
  },
  {
    id: "nav:schedules",
    label: "Go to Schedules",
    keywords: ["cron", "automation", "workflows"],
    icon: Clock,
    group: "navigation",
    priority: 70,
    execute: ({ navigate }) => navigate({ to: "/schedules" }),
  },
  {
    id: "nav:files",
    label: "Go to Files",
    keywords: ["documents", "browse"],
    icon: Folder,
    group: "navigation",
    priority: 60,
    execute: ({ navigate }) => navigate({ to: "/files" }),
  },
  {
    id: "nav:settings",
    label: "Go to Settings",
    keywords: ["preferences", "config"],
    shortcut: { key: ",", meta: true },
    icon: Settings,
    group: "navigation",
    priority: 50,
    execute: ({ navigate }) => navigate({ to: "/settings" }),
  },

  // Create actions
  {
    id: "create:task",
    label: "Quick Capture Task",
    keywords: ["new task", "add task", "capture"],
    shortcut: { key: "n", meta: true },
    icon: Plus,
    group: "create",
    priority: 100,
    execute: ({ openModal }) => openModal("quick-capture"),
  },
  {
    id: "create:thread",
    label: "New Conversation",
    keywords: ["new chat", "start chat"],
    shortcut: { key: "n", meta: true, shift: true },
    icon: MessageSquarePlus,
    group: "create",
    priority: 90,
    execute: ({ navigate }) => navigate({ to: "/chat" }), // TODO: create and navigate
  },

  // Help
  {
    id: "help:shortcuts",
    label: "Keyboard Shortcuts",
    keywords: ["keys", "hotkeys", "help"],
    shortcut: { key: "/", meta: true },
    icon: Keyboard,
    group: "help",
    priority: 100,
    execute: ({ openModal }) => openModal("keyboard-shortcuts"),
  },
  {
    id: "help:shortcuts:question",
    label: "Keyboard Shortcuts",
    shortcut: { key: "?" },
    icon: Keyboard,
    group: "help",
    showInPalette: false, // Don't show duplicate in palette
    execute: ({ openModal }) => openModal("keyboard-shortcuts"),
  },

  // View
  {
    id: "view:sidebar",
    label: "Toggle Sidebar",
    keywords: ["collapse", "expand", "hide sidebar"],
    shortcut: { key: "b", meta: true },
    icon: PanelLeft,
    group: "view",
    priority: 50,
    execute: () => {}, // Handled by sidebar provider
  },
];
```

### Task Commands

```typescript
// packages/app/src/commands/groups/tasks.ts

export const taskCommands: Command[] = [
  // View switching (tasks context)
  {
    id: "tasks:view:today",
    label: "View Today",
    shortcut: { key: "1" },
    contexts: ["tasks"],
    group: "view",
    priority: 100,
    execute: ({ navigate }) => navigate({ to: "/tasks", search: { view: "today" } }),
  },
  {
    id: "tasks:view:inbox",
    label: "View Inbox",
    shortcut: { key: "2" },
    contexts: ["tasks"],
    group: "view",
    priority: 90,
    execute: ({ navigate }) => navigate({ to: "/tasks", search: { view: "inbox" } }),
  },
  {
    id: "tasks:view:upcoming",
    label: "View Upcoming",
    shortcut: { key: "3" },
    contexts: ["tasks"],
    group: "view",
    priority: 80,
    execute: ({ navigate }) => navigate({ to: "/tasks", search: { view: "upcoming" } }),
  },
  {
    id: "tasks:view:completed",
    label: "View Completed",
    shortcut: { key: "4" },
    contexts: ["tasks"],
    group: "view",
    priority: 70,
    execute: ({ navigate }) => navigate({ to: "/tasks", search: { view: "completed" } }),
  },

  // Actions with selection
  {
    id: "tasks:complete",
    label: "Complete Task",
    keywords: ["done", "finish", "check"],
    shortcut: { key: "x" },
    icon: CheckCircle,
    contexts: ["tasks:selected"],
    group: "actions",
    priority: 100,
    execute: async ({ selectedIds }) => {
      // Toggle completion for selected tasks
    },
  },
  {
    id: "tasks:edit",
    label: "Edit Task",
    keywords: ["open", "details"],
    shortcut: { key: "Enter" },
    icon: Pencil,
    contexts: ["tasks:selected"],
    group: "actions",
    priority: 90,
    execute: ({ openModal }) => openModal("task-detail"),
  },
  {
    id: "tasks:delete",
    label: "Delete Task",
    keywords: ["remove", "trash"],
    shortcut: { key: "Backspace" },
    icon: Trash2,
    contexts: ["tasks:selected"],
    group: "actions",
    priority: 10,
    execute: async ({ selectedIds }) => {
      // Delete with confirmation
    },
  },

  // Move to status (nested palette)
  {
    id: "tasks:move",
    label: "Move to...",
    keywords: ["status", "change status"],
    shortcut: { key: "m" },
    icon: ArrowRight,
    contexts: ["tasks:selected"],
    group: "actions",
    priority: 80,
    subCommands: [
      {
        id: "tasks:move:today",
        label: "Today",
        shortcut: { key: "t" },
        group: "actions",
        execute: async ({ selectedIds }) => { /* update status */ },
      },
      {
        id: "tasks:move:inbox",
        label: "Inbox",
        shortcut: { key: "i" },
        group: "actions",
        execute: async ({ selectedIds }) => { /* update status */ },
      },
      {
        id: "tasks:move:upcoming",
        label: "Upcoming",
        shortcut: { key: "u" },
        group: "actions",
        execute: async ({ selectedIds }) => { /* update status */ },
      },
      {
        id: "tasks:move:someday",
        label: "Someday",
        shortcut: { key: "s" },
        group: "actions",
        execute: async ({ selectedIds }) => { /* update status */ },
      },
    ],
  },

  // Set priority (nested palette)
  {
    id: "tasks:priority",
    label: "Set Priority...",
    keywords: ["importance", "urgent"],
    shortcut: { key: "p" },
    icon: Flag,
    contexts: ["tasks:selected"],
    group: "actions",
    priority: 70,
    subCommands: [
      {
        id: "tasks:priority:high",
        label: "High",
        shortcut: { key: "1" },
        group: "actions",
        execute: async ({ selectedIds }) => { /* update priority */ },
      },
      {
        id: "tasks:priority:medium",
        label: "Medium",
        shortcut: { key: "2" },
        group: "actions",
        execute: async ({ selectedIds }) => { /* update priority */ },
      },
      {
        id: "tasks:priority:low",
        label: "Low",
        shortcut: { key: "3" },
        group: "actions",
        execute: async ({ selectedIds }) => { /* update priority */ },
      },
      {
        id: "tasks:priority:none",
        label: "None",
        shortcut: { key: "0" },
        group: "actions",
        execute: async ({ selectedIds }) => { /* update priority */ },
      },
    ],
  },

  // Create (tasks context)
  {
    id: "tasks:create",
    label: "New Task",
    keywords: ["add", "create"],
    shortcut: { key: "c" },
    icon: Plus,
    contexts: ["tasks"],
    group: "create",
    priority: 100,
    execute: ({ openModal }) => openModal("task-detail"),
  },
];
```

### Chat Commands

```typescript
// packages/app/src/commands/groups/chat.ts

export const chatCommands: Command[] = [
  {
    id: "chat:new",
    label: "New Conversation",
    shortcut: { key: "c" },
    icon: Plus,
    contexts: ["chat"],
    group: "create",
    priority: 100,
    execute: ({ navigate }) => {
      // Create thread and navigate
    },
  },
  {
    id: "chat:archive",
    label: "Archive Thread",
    keywords: ["done", "close"],
    shortcut: { key: "e" },
    icon: Archive,
    contexts: ["chat:thread"],
    group: "actions",
    priority: 100,
    execute: async ({ params }) => {
      // Archive thread by params.threadId
    },
  },
  {
    id: "chat:delete",
    label: "Delete Thread",
    keywords: ["remove", "trash"],
    shortcut: { key: "Backspace", meta: true },
    icon: Trash2,
    contexts: ["chat:thread"],
    group: "actions",
    priority: 10,
    execute: async ({ params }) => {
      // Delete with confirmation
    },
  },
  {
    id: "chat:copy-link",
    label: "Copy Link",
    keywords: ["share", "url"],
    shortcut: { key: "c", meta: true, shift: true },
    icon: Link,
    contexts: ["chat:thread"],
    group: "actions",
    priority: 50,
    execute: ({ params }) => {
      navigator.clipboard.writeText(`${window.location.origin}/chat/${params.threadId}`);
    },
  },
];
```

---

## Context Detection

### Route Context Provider

```typescript
// packages/app/src/commands/context.ts

import { useRouterState, useParams, useSearch } from "@tanstack/react-router";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { RouteContext, ExecuteContext, ModalName } from "./types";

interface CommandContextValue {
  /** Active route contexts */
  contexts: RouteContext[];

  /** Current route params */
  params: Record<string, string>;

  /** Current search params */
  search: Record<string, unknown>;

  /** Selected item IDs */
  selectedIds: string[];

  /** Type of selected items */
  selectionType?: "task" | "thread" | "habit" | "schedule";

  /** Set selection */
  setSelection: (ids: string[], type?: "task" | "thread" | "habit" | "schedule") => void;

  /** Clear selection */
  clearSelection: () => void;

  /** Currently open modal */
  activeModal: ModalName | null;

  /** Open a modal */
  openModal: (name: ModalName) => void;

  /** Close current modal */
  closeModal: () => void;
}

const CommandContext = createContext<CommandContextValue | null>(null);

export function CommandContextProvider({ children }: { children: ReactNode }) {
  const routerState = useRouterState();
  const params = useParams({ strict: false }) as Record<string, string>;
  const search = useSearch({ strict: false }) as Record<string, unknown>;

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectionType, setSelectionType] = useState<CommandContextValue["selectionType"]>();
  const [activeModal, setActiveModal] = useState<ModalName | null>(null);

  // Derive contexts from current route
  const contexts = useMemo(() => {
    const pathname = routerState.location.pathname;
    const result: RouteContext[] = ["global"];

    // Chat contexts
    if (pathname.startsWith("/chat")) {
      result.push("chat");
      if (pathname.match(/^\/chat\/[^/]+$/)) {
        result.push("chat:thread");
      }
    }

    // Tasks contexts
    if (pathname.startsWith("/tasks")) {
      result.push("tasks");
      const view = search?.view as string;
      if (view === "today") result.push("tasks:today");
      if (view === "inbox") result.push("tasks:inbox");
      if (selectedIds.length > 0 && selectionType === "task") {
        result.push("tasks:selected");
      }
    }

    // Habits contexts
    if (pathname.startsWith("/habits")) {
      result.push("habits");
      if (selectedIds.length > 0 && selectionType === "habit") {
        result.push("habits:selected");
      }
    }

    // Schedules contexts
    if (pathname.startsWith("/schedules")) {
      result.push("schedules");
      if (pathname.match(/^\/schedules\/[^/]+$/)) {
        result.push("schedules:detail");
      }
    }

    // Files context
    if (pathname.startsWith("/files")) {
      result.push("files");
    }

    // Settings context
    if (pathname.startsWith("/settings")) {
      result.push("settings");
    }

    return result;
  }, [routerState.location.pathname, search, selectedIds, selectionType]);

  const setSelection = (ids: string[], type?: typeof selectionType) => {
    setSelectedIds(ids);
    setSelectionType(type);
  };

  const clearSelection = () => {
    setSelectedIds([]);
    setSelectionType(undefined);
  };

  const value: CommandContextValue = {
    contexts,
    params,
    search,
    selectedIds,
    selectionType,
    setSelection,
    clearSelection,
    activeModal,
    openModal: setActiveModal,
    closeModal: () => setActiveModal(null),
  };

  return (
    <CommandContext.Provider value={value}>
      {children}
    </CommandContext.Provider>
  );
}

export function useCommandContext() {
  const context = useContext(CommandContext);
  if (!context) {
    throw new Error("useCommandContext must be used within CommandContextProvider");
  }
  return context;
}
```

---

## Components

### Keyboard Shortcuts Help Dialog

```typescript
// packages/app/src/commands/components/KeyboardShortcutsDialog.tsx

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { useCommands } from "../registry";
import { useCommandContext } from "../context";
import type { Command, CommandGroup } from "../types";

interface KeyboardShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const GROUP_LABELS: Record<CommandGroup, string> = {
  navigation: "Navigation",
  actions: "Actions",
  create: "Create",
  view: "View",
  selection: "Selection",
  help: "Help",
};

const GROUP_ORDER: CommandGroup[] = ["navigation", "create", "actions", "view", "selection", "help"];

export function KeyboardShortcutsDialog({ open, onOpenChange }: KeyboardShortcutsDialogProps) {
  const { contexts } = useCommandContext();
  const { getAllCommands } = useCommands();

  // Get all commands with shortcuts, grouped by group
  const commandsByGroup = getAllCommands()
    .filter((cmd) => cmd.shortcut && cmd.showInPalette !== false)
    .reduce((acc, cmd) => {
      if (!acc[cmd.group]) acc[cmd.group] = [];
      acc[cmd.group].push(cmd);
      return acc;
    }, {} as Record<CommandGroup, Command[]>);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Keyboard Shortcuts</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {GROUP_ORDER.map((group) => {
            const commands = commandsByGroup[group];
            if (!commands?.length) return null;

            return (
              <div key={group}>
                <h3 className="text-sm font-medium text-muted-foreground mb-3">
                  {GROUP_LABELS[group]}
                </h3>
                <div className="space-y-2">
                  {commands.map((cmd) => (
                    <ShortcutRow key={cmd.id} command={cmd} contexts={contexts} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 pt-4 border-t text-xs text-muted-foreground">
          <p>
            Press <Kbd>Cmd</Kbd> <Kbd>K</Kbd> to open the command palette.
            Some shortcuts are only available in specific contexts.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ShortcutRow({ command, contexts }: { command: Command; contexts: RouteContext[] }) {
  const isActive = !command.contexts || command.contexts.some((c) => contexts.includes(c));

  return (
    <div
      className={cn(
        "flex items-center justify-between py-1.5",
        !isActive && "opacity-50"
      )}
    >
      <div className="flex items-center gap-2">
        {command.icon && <command.icon className="h-4 w-4 text-muted-foreground" />}
        <span className="text-sm">{command.label}</span>
        {command.contexts && (
          <span className="text-xs text-muted-foreground">
            ({command.contexts.join(", ")})
          </span>
        )}
      </div>
      <ShortcutDisplay shortcut={command.shortcut!} />
    </div>
  );
}

function ShortcutDisplay({ shortcut }: { shortcut: Shortcut }) {
  if (shortcut.display) {
    return <Kbd>{shortcut.display}</Kbd>;
  }

  const parts = [];
  if (shortcut.meta) parts.push("⌘");
  if (shortcut.shift) parts.push("⇧");
  if (shortcut.alt) parts.push("⌥");
  parts.push(shortcut.key.toUpperCase());

  return (
    <div className="flex items-center gap-0.5">
      {parts.map((part, i) => (
        <Kbd key={i}>{part}</Kbd>
      ))}
    </div>
  );
}
```

### ShortcutTooltip Component

Linear-style tooltip that shows the action and its keyboard shortcut:

```typescript
// packages/app/src/commands/components/ShortcutTooltip.tsx

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Kbd } from "@/components/ui/kbd";
import type { Shortcut } from "../types";

interface ShortcutTooltipProps {
  children: React.ReactNode;
  label: string;
  shortcut?: Shortcut;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
}

export function ShortcutTooltip({
  children,
  label,
  shortcut,
  side = "top",
  align = "center",
}: ShortcutTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side} align={align} className="flex items-center gap-2">
        <span>{label}</span>
        {shortcut && <ShortcutKeys shortcut={shortcut} />}
      </TooltipContent>
    </Tooltip>
  );
}

function ShortcutKeys({ shortcut }: { shortcut: Shortcut }) {
  if (shortcut.display) {
    return <Kbd>{shortcut.display}</Kbd>;
  }

  return (
    <span className="flex items-center gap-0.5">
      {shortcut.meta && <Kbd>⌘</Kbd>}
      {shortcut.shift && <Kbd>⇧</Kbd>}
      {shortcut.alt && <Kbd>⌥</Kbd>}
      <Kbd>{shortcut.key.toUpperCase()}</Kbd>
    </span>
  );
}
```

**Usage example:**

```tsx
// In a component
import { ShortcutTooltip } from "@/commands/components/ShortcutTooltip";

<ShortcutTooltip label="New Task" shortcut={{ key: "n", meta: true }}>
  <Button onClick={handleNewTask}>
    <Plus className="h-4 w-4" />
    New Task
  </Button>
</ShortcutTooltip>
```

### Updated Command Palette

```typescript
// packages/app/src/commands/components/CommandPalette.tsx

import { useCallback, useEffect, useMemo, useState } from "react";
import Fuse from "fuse.js";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { useCommands } from "../registry";
import { useCommandContext } from "../context";
import type { Command, CommandGroup as CmdGroup } from "../types";

const GROUP_LABELS: Record<CmdGroup, string> = {
  actions: "Actions",
  create: "Create",
  navigation: "Navigation",
  view: "View",
  selection: "Selection",
  help: "Help",
};

// Order: contextual actions first, then create, then navigation
const GROUP_ORDER: CmdGroup[] = ["actions", "selection", "create", "navigation", "view", "help"];

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const { contexts, params, search, selectedIds, selectionType } = useCommandContext();
  const { getAvailableCommands, executeCommand } = useCommands();

  const [query, setQuery] = useState("");
  const [activeSubCommands, setActiveSubCommands] = useState<Command[] | null>(null);

  // Reset state when dialog closes
  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveSubCommands(null);
    }
  }, [open]);

  // Get commands available in current context
  const availableCommands = useMemo(() => {
    if (activeSubCommands) return activeSubCommands;
    return getAvailableCommands(contexts);
  }, [getAvailableCommands, contexts, activeSubCommands]);

  // Set up fuzzy search
  const fuse = useMemo(() => {
    return new Fuse(availableCommands, {
      keys: [
        { name: "label", weight: 2 },
        { name: "keywords", weight: 1 },
      ],
      threshold: 0.4,
      includeScore: true,
    });
  }, [availableCommands]);

  // Filter and sort commands
  const filteredCommands = useMemo(() => {
    if (!query) {
      // Group and sort by priority when no query
      return availableCommands
        .filter((cmd) => cmd.showInPalette !== false)
        .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    }

    return fuse.search(query).map((result) => result.item);
  }, [query, fuse, availableCommands]);

  // Group commands
  const groupedCommands = useMemo(() => {
    const groups: Partial<Record<CmdGroup, Command[]>> = {};

    for (const cmd of filteredCommands) {
      if (!groups[cmd.group]) groups[cmd.group] = [];
      groups[cmd.group]!.push(cmd);
    }

    return groups;
  }, [filteredCommands]);

  const handleSelect = useCallback(
    async (command: Command) => {
      if (command.subCommands) {
        // Enter nested palette
        setActiveSubCommands(command.subCommands);
        setQuery("");
        return;
      }

      onOpenChange(false);
      await executeCommand(command.id);
    },
    [executeCommand, onOpenChange]
  );

  const handleBack = useCallback(() => {
    setActiveSubCommands(null);
    setQuery("");
  }, []);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder={activeSubCommands ? "Select an option..." : "Type a command or search..."}
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        {activeSubCommands && (
          <CommandItem onSelect={handleBack}>
            ← Back
          </CommandItem>
        )}

        {GROUP_ORDER.map((group) => {
          const commands = groupedCommands[group];
          if (!commands?.length) return null;

          return (
            <CommandGroup key={group} heading={GROUP_LABELS[group]}>
              {commands.map((cmd) => (
                <CommandItem
                  key={cmd.id}
                  value={cmd.label}
                  onSelect={() => handleSelect(cmd)}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    {cmd.icon && <cmd.icon className="h-4 w-4" />}
                    <span>{cmd.label}</span>
                    {cmd.subCommands && (
                      <span className="text-muted-foreground">→</span>
                    )}
                  </div>
                  {cmd.shortcut && (
                    <ShortcutDisplay shortcut={cmd.shortcut} />
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}
      </CommandList>
    </CommandDialog>
  );
}
```

---

## Extensibility & Sync Tooling

### Command Registration Pattern

New features register commands via a simple pattern:

```typescript
// packages/app/src/commands/registry.ts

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

// Validate commands on startup (dev only)
if (process.env.NODE_ENV === "development") {
  validateCommands(allCommands);
}

function validateCommands(commands: Command[]) {
  const ids = new Set<string>();
  const shortcuts = new Map<string, string>();

  for (const cmd of commands) {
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
  }
}
```

### ESLint Rule for Command Sync (Optional)

Create a custom ESLint rule to warn when adding new routes/features without commands:

```typescript
// packages/app/eslint-rules/require-commands.js

module.exports = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Ensure new routes have associated commands",
    },
    messages: {
      missingCommands: "New route '{{ route }}' should have associated commands in src/commands/groups/",
    },
  },
  create(context) {
    return {
      // Check for new route files
      Program(node) {
        const filename = context.getFilename();
        if (filename.includes("/routes/") && !filename.includes("__root")) {
          // TODO: Check if corresponding commands exist
        }
      },
    };
  },
};
```

### Feature Checklist Template

Add to PR template or feature docs:

```markdown
## Feature Checklist

- [ ] Added route(s) in `src/routes/`
- [ ] Added commands in `src/commands/groups/`
  - [ ] Navigation command (if new route)
  - [ ] Create command (if feature creates items)
  - [ ] Action commands (if feature has item actions)
- [ ] Added tooltips with shortcuts to buttons
- [ ] Updated keyboard shortcuts help dialog (automatic if using registry)
- [ ] Tested shortcut conflicts with existing shortcuts
```

---

## Implementation Plan

### Phase 1: Foundation (Core Infrastructure)

**Files to create/modify:**
- `src/commands/types.ts` - Type definitions
- `src/commands/registry.ts` - Command registry with validation
- `src/commands/context.ts` - Context provider and hooks
- `src/commands/shortcuts.ts` - Keyboard shortcut handler
- `src/commands/index.ts` - Public exports

**Tasks:**
- [ ] Create types for Command, RouteContext, ExecuteContext
- [ ] Create CommandContextProvider with route detection
- [ ] Create useCommands hook for accessing/executing commands
- [ ] Create keyboard shortcut listener with conflict detection
- [ ] Add validation for duplicate IDs and shortcut conflicts

### Phase 2: Global Commands

**Files to create/modify:**
- `src/commands/groups/global.ts` - Global commands
- `src/components/layout/AppLayout.tsx` - Integrate provider

**Tasks:**
- [ ] Define all global navigation commands
- [ ] Define create commands (quick capture, new thread)
- [ ] Define help commands (keyboard shortcuts dialog)
- [ ] Wire up CommandContextProvider in AppLayout
- [ ] Replace existing `useKeyboardShortcuts` with new system

### Phase 3: Keyboard Shortcuts Dialog

**Files to create/modify:**
- `src/commands/components/KeyboardShortcutsDialog.tsx` - Help dialog

**Tasks:**
- [ ] Create dialog component showing all shortcuts by group
- [ ] Show context indicators for contextual shortcuts
- [ ] Add `?` and `Cmd+/` shortcuts to open dialog
- [ ] Style to match existing dialog patterns

### Phase 4: Contextual Commands

**Files to create/modify:**
- `src/commands/groups/tasks.ts` - Task commands
- `src/commands/groups/chat.ts` - Chat commands
- `src/commands/groups/habits.ts` - Habit commands
- `src/commands/groups/schedules.ts` - Schedule commands

**Tasks:**
- [ ] Define task view switching commands (1-4 keys)
- [ ] Define task selection actions (complete, delete, move, priority)
- [ ] Define chat thread actions (archive, delete, copy link)
- [ ] Define habit actions (record, archive)
- [ ] Define schedule actions (edit, delete, run now)
- [ ] Wire up selection state from existing components

### Phase 5: Updated Command Palette

**Files to create/modify:**
- `src/commands/components/CommandPalette.tsx` - Refactored palette
- Add `fuse.js` dependency

**Tasks:**
- [ ] Refactor CommandPalette to use command registry
- [ ] Add fuzzy search with fuse.js
- [ ] Group commands by type with proper ordering
- [ ] Show contextual actions first
- [ ] Display shortcut hints in palette
- [ ] Implement nested palettes for "Move to..." and "Set priority..."

### Phase 6: Tooltip Integration

**Files to create/modify:**
- `src/commands/components/ShortcutTooltip.tsx` - Tooltip wrapper
- Update button components across the app

**Tasks:**
- [ ] Create ShortcutTooltip component
- [ ] Add tooltips to task list action buttons
- [ ] Add tooltips to chat action buttons
- [ ] Add tooltips to sidebar navigation
- [ ] Add tooltips to top bar actions

### Phase 7: Testing & Documentation

**Tasks:**
- [ ] Add unit tests for command registry
- [ ] Add unit tests for context detection
- [ ] Add integration tests for keyboard shortcuts
- [ ] Test shortcut conflicts with browser defaults
- [ ] Update feature checklist template
- [ ] Document command registration pattern for new features

---

## Complete Shortcut Reference

### Global Shortcuts

| Shortcut | Action | Notes |
|----------|--------|-------|
| `Cmd+K` | Open command palette | Primary navigation method |
| `Cmd+N` | Quick capture task | |
| `Cmd+Shift+N` | New conversation | |
| `Cmd+,` | Open Settings | |
| `Cmd+B` | Toggle sidebar | |
| `Cmd+/` | Keyboard shortcuts help | |
| `?` | Keyboard shortcuts help | |
| `Escape` | Close modal / Clear selection | |

### Tasks Page

| Shortcut | Action | Context |
|----------|--------|---------|
| `1` | View Today | /tasks |
| `2` | View Inbox | /tasks |
| `3` | View Upcoming | /tasks |
| `4` | View Completed | /tasks |
| `C` | New task | /tasks |
| `X` | Complete task | With selection |
| `Enter` | Edit task | With selection |
| `Backspace` | Delete task | With selection |
| `M` | Move to... | With selection |
| `P` | Set priority... | With selection |

### Chat Page

| Shortcut | Action | Context |
|----------|--------|---------|
| `C` | New conversation | /chat |
| `E` | Archive thread | /chat/$threadId |
| `Cmd+Backspace` | Delete thread | /chat/$threadId |
| `Cmd+Shift+C` | Copy link | /chat/$threadId |

---

## Design Decisions

| Question | Decision | Rationale |
|----------|----------|-----------|
| Fuzzy search library | fuse.js | Most popular, well-maintained, good defaults |
| G-prefix navigation | No | Use `Cmd+K` palette for navigation instead - simpler |
| Nested palettes | Yes | In scope for v1 - "Move to...", "Set priority..." |
| Selection persistence | Clear on route change | Prevents confusion |
| Mobile support | Palette only (no shortcuts) | Shortcuts don't apply; palette accessible via button |
| Custom shortcuts | Not in v1 | Keep it simple initially |
