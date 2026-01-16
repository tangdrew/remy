import {
  CheckCircle,
  Pencil,
  Trash2,
  ArrowRight,
  Flag,
  Plus,
  Calendar,
  Inbox,
  CalendarDays,
  CheckSquare,
} from "lucide-react";
import type { Command } from "../types";

export const taskCommands: Command[] = [
  // View switching (tasks context)
  {
    id: "tasks:view:today",
    label: "View Today",
    shortcut: { key: "1" },
    icon: Calendar,
    contexts: ["tasks"],
    group: "view",
    priority: 100,
    execute: ({ navigate }) => navigate({ to: "/tasks/$view", params: { view: "today" } }),
  },
  {
    id: "tasks:view:inbox",
    label: "View Inbox",
    shortcut: { key: "2" },
    icon: Inbox,
    contexts: ["tasks"],
    group: "view",
    priority: 90,
    execute: ({ navigate }) => navigate({ to: "/tasks/$view", params: { view: "inbox" } }),
  },
  {
    id: "tasks:view:upcoming",
    label: "View Upcoming",
    shortcut: { key: "3" },
    icon: CalendarDays,
    contexts: ["tasks"],
    group: "view",
    priority: 80,
    execute: ({ navigate }) => navigate({ to: "/tasks/$view", params: { view: "upcoming" } }),
  },
  {
    id: "tasks:view:completed",
    label: "View Completed",
    shortcut: { key: "4" },
    icon: CheckSquare,
    contexts: ["tasks"],
    group: "view",
    priority: 70,
    execute: ({ navigate }) => navigate({ to: "/tasks/$view", params: { view: "completed" } }),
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
      // This will be wired up when integrating with the task store
      console.log("Toggle completion for tasks:", selectedIds);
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
      console.log("Delete tasks:", selectedIds);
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
    execute: () => {}, // No-op - handled by sub-palette
    subCommands: [
      {
        id: "tasks:move:today",
        label: "Today",
        shortcut: { key: "t" },
        icon: Calendar,
        group: "actions",
        execute: async ({ selectedIds }) => {
          console.log("Move to today:", selectedIds);
        },
      },
      {
        id: "tasks:move:inbox",
        label: "Inbox",
        shortcut: { key: "i" },
        icon: Inbox,
        group: "actions",
        execute: async ({ selectedIds }) => {
          console.log("Move to inbox:", selectedIds);
        },
      },
      {
        id: "tasks:move:upcoming",
        label: "Upcoming",
        shortcut: { key: "u" },
        icon: CalendarDays,
        group: "actions",
        execute: async ({ selectedIds }) => {
          console.log("Move to upcoming:", selectedIds);
        },
      },
      {
        id: "tasks:move:someday",
        label: "Someday",
        shortcut: { key: "s" },
        group: "actions",
        execute: async ({ selectedIds }) => {
          console.log("Move to someday:", selectedIds);
        },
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
    execute: () => {}, // No-op - handled by sub-palette
    subCommands: [
      {
        id: "tasks:priority:high",
        label: "High",
        shortcut: { key: "1" },
        group: "actions",
        execute: async ({ selectedIds }) => {
          console.log("Set high priority:", selectedIds);
        },
      },
      {
        id: "tasks:priority:medium",
        label: "Medium",
        shortcut: { key: "2" },
        group: "actions",
        execute: async ({ selectedIds }) => {
          console.log("Set medium priority:", selectedIds);
        },
      },
      {
        id: "tasks:priority:low",
        label: "Low",
        shortcut: { key: "3" },
        group: "actions",
        execute: async ({ selectedIds }) => {
          console.log("Set low priority:", selectedIds);
        },
      },
      {
        id: "tasks:priority:none",
        label: "None",
        shortcut: { key: "0" },
        group: "actions",
        execute: async ({ selectedIds }) => {
          console.log("Clear priority:", selectedIds);
        },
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
    execute: ({ openModal }) => openModal("quick-capture"),
  },
];
