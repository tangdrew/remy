import { Plus, CheckCircle, Archive, Pencil, Trash2 } from "lucide-react";
import type { Command } from "../types";

export const habitCommands: Command[] = [
  {
    id: "habits:create",
    label: "New Habit",
    keywords: ["add", "create"],
    shortcut: { key: "c" },
    icon: Plus,
    contexts: ["habits"],
    group: "create",
    priority: 100,
    execute: ({ openModal }) => openModal("habit-detail"),
  },
  {
    id: "habits:record",
    label: "Record Habit",
    keywords: ["log", "check", "complete", "done"],
    shortcut: { key: "x" },
    icon: CheckCircle,
    contexts: ["habits:selected"],
    group: "actions",
    priority: 100,
    execute: async ({ selectedIds }) => {
      // Record habit completion
      console.log("Record habit:", selectedIds);
    },
  },
  {
    id: "habits:edit",
    label: "Edit Habit",
    keywords: ["modify", "change"],
    shortcut: { key: "Enter" },
    icon: Pencil,
    contexts: ["habits:selected"],
    group: "actions",
    priority: 90,
    execute: ({ openModal }) => openModal("habit-detail"),
  },
  {
    id: "habits:archive",
    label: "Archive Habit",
    keywords: ["hide", "done"],
    shortcut: { key: "e" },
    icon: Archive,
    contexts: ["habits:selected"],
    group: "actions",
    priority: 50,
    execute: async ({ selectedIds }) => {
      // Archive habit
      console.log("Archive habit:", selectedIds);
    },
  },
  {
    id: "habits:delete",
    label: "Delete Habit",
    keywords: ["remove", "trash"],
    shortcut: { key: "Backspace" },
    icon: Trash2,
    contexts: ["habits:selected"],
    group: "actions",
    priority: 10,
    execute: async ({ selectedIds }) => {
      // Delete with confirmation
      console.log("Delete habit:", selectedIds);
    },
  },
];
