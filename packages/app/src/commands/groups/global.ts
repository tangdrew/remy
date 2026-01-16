import {
  MessageSquare,
  CheckSquare,
  Calendar,
  Inbox,
  Activity,
  Clock,
  Folder,
  Settings,
  Plus,
  MessageSquarePlus,
  Keyboard,
  PanelLeft,
  Search,
  Layers,
  Bot,
} from "lucide-react";
import type { Command } from "../types";

export const globalCommands: Command[] = [
  // Command Palette (special - opens palette itself)
  {
    id: "global:command-palette",
    label: "Open Command Palette",
    keywords: ["search", "find", "commands"],
    shortcut: { key: "k", meta: true },
    icon: Search,
    group: "navigation",
    priority: 200,
    showInPalette: false, // Don't show in palette since it opens the palette
    execute: ({ openModal }) => openModal("command-palette"),
  },

  // Navigation - G-prefix shortcuts (Linear/Gmail style)
  {
    id: "nav:chat",
    label: "Go to Chat",
    keywords: ["conversations", "messages", "threads"],
    shortcut: { key: "g c", display: "G C" },
    icon: MessageSquare,
    group: "navigation",
    priority: 100,
    execute: ({ navigate }) => navigate({ to: "/chat" }),
  },
  {
    id: "nav:tasks",
    label: "Go to Tasks",
    keywords: ["todos", "todo"],
    shortcut: { key: "g a", display: "G A" }, // A for "all tasks"
    icon: CheckSquare,
    group: "navigation",
    priority: 100,
    execute: ({ navigate }) => navigate({ to: "/tasks" }),
  },
  // G-prefix navigation (Linear/Gmail style): press G, then second key
  {
    id: "nav:tasks:today",
    label: "Go to Today",
    keywords: ["daily", "now"],
    shortcut: { key: "g t", display: "G T" },
    icon: Calendar,
    group: "navigation",
    priority: 90,
    execute: ({ navigate }) => navigate({ to: "/tasks/$view", params: { view: "today" } }),
  },
  {
    id: "nav:tasks:inbox",
    label: "Go to Inbox",
    keywords: ["capture", "unsorted"],
    shortcut: { key: "g i", display: "G I" },
    icon: Inbox,
    group: "navigation",
    priority: 90,
    execute: ({ navigate }) => navigate({ to: "/tasks/$view", params: { view: "inbox" } }),
  },
  {
    id: "nav:orchestrate",
    label: "Go to Orchestrator",
    keywords: ["manage", "overview", "tasks", "threads", "blocked"],
    shortcut: { key: "g o", display: "G O" },
    icon: Layers,
    group: "navigation",
    priority: 85,
    execute: ({ navigate }) => navigate({ to: "/orchestrate" }),
  },
  {
    id: "nav:habits",
    label: "Go to Habits",
    keywords: ["tracking", "streaks"],
    shortcut: { key: "g h", display: "G H" },
    icon: Activity,
    group: "navigation",
    priority: 80,
    execute: ({ navigate }) => navigate({ to: "/habits" }),
  },
  {
    id: "nav:schedules",
    label: "Go to Schedules",
    keywords: ["cron", "automation", "workflows"],
    shortcut: { key: "g s", display: "G S" },
    icon: Clock,
    group: "navigation",
    priority: 70,
    execute: ({ navigate }) => navigate({ to: "/schedules" }),
  },
  {
    id: "nav:files",
    label: "Go to Files",
    keywords: ["documents", "browse"],
    shortcut: { key: "g f", display: "G F" },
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
  // Note: Cmd+N cannot be overridden in browsers (opens new window)
  // Using single-key 'C' for quick capture (Linear pattern)
  {
    id: "create:task",
    label: "Quick Capture Task",
    keywords: ["new task", "add task", "capture"],
    shortcut: { key: "c" },
    icon: Plus,
    group: "create",
    priority: 100,
    execute: ({ openModal }) => openModal("quick-capture"),
  },
  {
    id: "create:thread",
    label: "New Conversation",
    keywords: ["new chat", "start chat"],
    shortcut: { key: "c", shift: true },
    icon: MessageSquarePlus,
    group: "create",
    priority: 90,
    execute: ({ navigate }) => navigate({ to: "/chat" }), // TODO: create and navigate
  },
  {
    id: "task:assign-to-ai",
    label: "Assign to AI",
    keywords: ["ai", "agent", "automate", "delegate"],
    shortcut: { key: "a", meta: true, shift: true },
    icon: Bot,
    group: "create",
    priority: 85,
    execute: () => {
      // TODO: Full implementation requires context about selected task
      console.log("Assign to AI shortcut triggered (Cmd+Shift+A)");
    },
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
    execute: ({ toggleSidebar }) => toggleSidebar?.(),
  },
];
