import { useCallback, useEffect, useMemo, useState } from "react";
import Fuse from "fuse.js";
import { ArrowLeft, Activity, CheckSquare, MessageSquare } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { useCommands, getAvailableCommands } from "../registry";
import { useCommandContext } from "../context";
import { getShortcutParts } from "../shortcuts";
import { useHabits } from "@/hooks/use-habits";
import { useTasks } from "@/hooks/use-tasks";
import { useThreads } from "@/hooks/use-threads";
import type { Command, CommandGroup as CmdGroup, Shortcut } from "../types";

const GROUP_LABELS: Record<CmdGroup, string> = {
  actions: "Actions",
  create: "Create",
  navigation: "Navigation",
  view: "View",
  selection: "Selection",
  help: "Help",
};

// Order: contextual actions first, then create, then navigation
const GROUP_ORDER: CmdGroup[] = [
  "actions",
  "selection",
  "create",
  "navigation",
  "view",
  "help",
];

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Types for search results
type SearchResultType = "command" | "thread" | "task" | "habit";

interface SearchResult {
  id: string;
  type: SearchResultType;
  label: string;
  subtitle?: string;
  icon?: React.ComponentType<{ className?: string }>;
  group: CmdGroup;
  priority: number;
  command?: Command;
  path?: string;
  shortcut?: Shortcut;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const { contexts } = useCommandContext();
  const { executeCommand } = useCommands();
  const navigate = useNavigate();

  // Get content data for search
  const { threads } = useThreads();
  const { tasks } = useTasks();
  const { habits } = useHabits();

  const [query, setQuery] = useState("");
  const [activeSubCommands, setActiveSubCommands] = useState<Command[] | null>(
    null
  );

  // Reset state when dialog closes
  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveSubCommands(null);
    }
  }, [open]);

  // Build all searchable items (commands + content)
  const allItems = useMemo(() => {
    const items: SearchResult[] = [];

    if (activeSubCommands) {
      // When in sub-menu, only show sub-commands
      for (const cmd of activeSubCommands) {
        items.push({
          id: cmd.id,
          type: "command",
          label: cmd.label,
          subtitle: cmd.keywords?.join(", "),
          icon: cmd.icon,
          group: cmd.group,
          priority: cmd.priority ?? 0,
          command: cmd,
          shortcut: cmd.shortcut,
        });
      }
    } else {
      // Get available commands for current context
      const commands = getAvailableCommands(contexts);
      for (const cmd of commands) {
        if (cmd.showInPalette === false) continue;

        items.push({
          id: cmd.id,
          type: "command",
          label: cmd.label,
          subtitle: cmd.keywords?.join(", "),
          icon: cmd.icon,
          group: cmd.group,
          priority: cmd.priority ?? 0,
          command: cmd,
          shortcut: cmd.shortcut,
        });
      }

      // Add content items when there's a search query
      // Active threads
      for (const thread of threads.filter((t) => t.status === "active")) {
        items.push({
          id: `thread:${thread.id}`,
          type: "thread",
          label: thread.title,
          subtitle: thread.preview,
          icon: MessageSquare,
          group: "navigation",
          priority: 0,
          path: `/chat/${thread.id}`,
        });
      }

      // Incomplete tasks
      for (const task of tasks.filter((t) => !t.completed)) {
        items.push({
          id: `task:${task.id}`,
          type: "task",
          label: task.title,
          subtitle: task.description,
          icon: CheckSquare,
          group: "navigation",
          priority: 0,
          path: "/tasks",
        });
      }

      // Active habits
      for (const habit of habits.filter((h) => !h.archived)) {
        items.push({
          id: `habit:${habit.id}`,
          type: "habit",
          label: habit.name,
          subtitle: habit.unit ? `Track ${habit.unit}` : "Track daily",
          icon: Activity,
          group: "navigation",
          priority: 0,
          path: "/habits",
        });
      }
    }

    return items;
  }, [contexts, activeSubCommands, threads, tasks, habits]);

  // Set up fuzzy search
  const fuse = useMemo(() => {
    return new Fuse(allItems, {
      keys: [
        { name: "label", weight: 2 },
        { name: "subtitle", weight: 1 },
      ],
      threshold: 0.4,
      includeScore: true,
    });
  }, [allItems]);

  // Filter and sort items
  const filteredItems = useMemo(() => {
    if (!query) {
      // Sort by priority when no query, commands first
      return allItems
        .filter((item) => item.type === "command")
        .sort((a, b) => b.priority - a.priority);
    }

    // Fuzzy search across all items
    return fuse.search(query).map((result) => result.item);
  }, [query, fuse, allItems]);

  // Group items for display
  const groupedItems = useMemo(() => {
    const groups: Partial<Record<CmdGroup | "content", SearchResult[]>> = {};

    for (const item of filteredItems) {
      if (item.type === "command") {
        if (!groups[item.group]) groups[item.group] = [];
        groups[item.group]!.push(item);
      } else {
        // Group all content items together
        if (!groups.content) groups.content = [];
        groups.content.push(item);
      }
    }

    return groups;
  }, [filteredItems]);

  const handleSelect = useCallback(
    async (item: SearchResult) => {
      if (item.command) {
        // It's a command
        if (item.command.subCommands) {
          // Enter nested palette
          setActiveSubCommands(item.command.subCommands);
          setQuery("");
          return;
        }

        onOpenChange(false);
        await executeCommand(item.command.id);
      } else if (item.path) {
        // It's a content item - navigate
        onOpenChange(false);
        navigate({ to: item.path });
      }
    },
    [executeCommand, navigate, onOpenChange]
  );

  const handleBack = useCallback(() => {
    setActiveSubCommands(null);
    setQuery("");
  }, []);

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput
        placeholder={
          activeSubCommands
            ? "Select an option..."
            : "Type a command or search..."
        }
        value={query}
        onValueChange={setQuery}
      />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>

        {activeSubCommands && (
          <CommandItem
            onSelect={handleBack}
            className="flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </CommandItem>
        )}

        {GROUP_ORDER.map((group) => {
          const items = groupedItems[group];
          if (!items?.length) return null;

          return (
            <CommandGroup key={group} heading={GROUP_LABELS[group]}>
              {items.map((item) => (
                <CommandItem
                  key={item.id}
                  value={`${item.label} ${item.subtitle || ""}`}
                  onSelect={() => handleSelect(item)}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    {item.icon && <item.icon className="h-4 w-4" />}
                    <span>{item.label}</span>
                    {item.command?.subCommands && (
                      <span className="text-muted-foreground">→</span>
                    )}
                  </div>
                  {item.shortcut && <ShortcutDisplay shortcut={item.shortcut} />}
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}

        {/* Content items (threads, tasks, habits) */}
        {groupedItems.content && groupedItems.content.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Content">
              {groupedItems.content.map((item) => (
                <CommandItem
                  key={item.id}
                  value={`${item.label} ${item.subtitle || ""}`}
                  onSelect={() => handleSelect(item)}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    {item.icon && <item.icon className="h-4 w-4" />}
                    <div className="flex flex-col">
                      <span>{item.label}</span>
                      {item.subtitle && (
                        <span className="text-muted-foreground text-xs line-clamp-1">
                          {item.subtitle}
                        </span>
                      )}
                    </div>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}

function ShortcutDisplay({ shortcut }: { shortcut: Shortcut }) {
  const parts = getShortcutParts(shortcut);

  return (
    <KbdGroup>
      {parts.map((part, i) => (
        <Kbd key={i}>{part}</Kbd>
      ))}
    </KbdGroup>
  );
}
