import { Plus, Archive, Trash2, Link } from "lucide-react";
import type { Command } from "../types";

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
      // For now, just navigate to /chat which shows the new thread view
      navigate({ to: "/chat" });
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
      console.log("Archive thread:", params.threadId);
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
      console.log("Delete thread:", params.threadId);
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
      navigator.clipboard.writeText(
        `${window.location.origin}/chat/${params.threadId}`
      );
    },
  },
];
