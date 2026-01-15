import { Plus, Pencil, Trash2, Play, Pause, RefreshCw } from "lucide-react";
import type { Command } from "../types";

export const scheduleCommands: Command[] = [
  {
    id: "schedules:create",
    label: "New Schedule",
    keywords: ["add", "create", "automation"],
    shortcut: { key: "c" },
    icon: Plus,
    contexts: ["schedules"],
    group: "create",
    priority: 100,
    execute: ({ navigate }) => {
      // Navigate to new schedule creation
      navigate({ to: "/schedules/new" });
    },
  },
  {
    id: "schedules:edit",
    label: "Edit Schedule",
    keywords: ["modify", "change"],
    shortcut: { key: "Enter" },
    icon: Pencil,
    contexts: ["schedules:detail"],
    group: "actions",
    priority: 90,
    execute: async ({ params }) => {
      // Edit schedule
      console.log("Edit schedule:", params.scheduleId);
    },
  },
  {
    id: "schedules:run",
    label: "Run Now",
    keywords: ["execute", "trigger", "start"],
    shortcut: { key: "r" },
    icon: Play,
    contexts: ["schedules:detail"],
    group: "actions",
    priority: 100,
    execute: async ({ params }) => {
      // Trigger schedule run
      console.log("Run schedule:", params.scheduleId);
    },
  },
  {
    id: "schedules:toggle",
    label: "Toggle Schedule",
    keywords: ["enable", "disable", "pause", "resume"],
    shortcut: { key: "p" },
    icon: Pause,
    contexts: ["schedules:detail"],
    group: "actions",
    priority: 80,
    execute: async ({ params }) => {
      // Toggle schedule enabled state
      console.log("Toggle schedule:", params.scheduleId);
    },
  },
  {
    id: "schedules:refresh",
    label: "Refresh Status",
    keywords: ["reload", "update"],
    shortcut: { key: "r", meta: true },
    icon: RefreshCw,
    contexts: ["schedules"],
    group: "view",
    priority: 50,
    execute: async () => {
      // Refresh schedules list
      console.log("Refresh schedules");
    },
  },
  {
    id: "schedules:delete",
    label: "Delete Schedule",
    keywords: ["remove", "trash"],
    shortcut: { key: "Backspace" },
    icon: Trash2,
    contexts: ["schedules:detail"],
    group: "actions",
    priority: 10,
    execute: async ({ params }) => {
      // Delete with confirmation
      console.log("Delete schedule:", params.scheduleId);
    },
  },
];
