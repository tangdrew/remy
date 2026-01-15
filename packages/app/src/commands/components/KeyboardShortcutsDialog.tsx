import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { getAllCommands } from "../registry";
import { useCommandContext } from "../context";
import { getShortcutParts } from "../shortcuts";
import type { Command, CommandGroup, RouteContext, Shortcut } from "../types";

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

const GROUP_ORDER: CommandGroup[] = [
  "navigation",
  "create",
  "actions",
  "view",
  "selection",
  "help",
];

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: KeyboardShortcutsDialogProps) {
  const { contexts } = useCommandContext();

  // Get all commands with shortcuts, grouped by group
  const commandsByGroup = getAllCommands()
    .filter((cmd) => cmd.shortcut && cmd.showInPalette !== false)
    .reduce(
      (acc, cmd) => {
        if (!acc[cmd.group]) acc[cmd.group] = [];
        acc[cmd.group].push(cmd);
        return acc;
      },
      {} as Record<CommandGroup, Command[]>
    );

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
                    <ShortcutRow
                      key={cmd.id}
                      command={cmd}
                      contexts={contexts}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 pt-4 border-t text-xs text-muted-foreground">
          <p>
            Press <Kbd>⌘</Kbd> <Kbd>K</Kbd> to open the command palette. Some
            shortcuts are only available in specific contexts.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ShortcutRow({
  command,
  contexts,
}: {
  command: Command;
  contexts: RouteContext[];
}) {
  const isActive =
    !command.contexts || command.contexts.some((c) => contexts.includes(c));

  return (
    <div
      className={cn(
        "flex items-center justify-between py-1.5",
        !isActive && "opacity-50"
      )}
    >
      <div className="flex items-center gap-2">
        {command.icon && (
          <command.icon className="h-4 w-4 text-muted-foreground" />
        )}
        <span className="text-sm">{command.label}</span>
        {command.contexts && (
          <span className="text-xs text-muted-foreground">
            ({formatContexts(command.contexts)})
          </span>
        )}
      </div>
      <ShortcutDisplay shortcut={command.shortcut!} />
    </div>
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

function formatContexts(contexts: RouteContext[]): string {
  return contexts
    .map((ctx) => {
      switch (ctx) {
        case "tasks":
          return "Tasks";
        case "tasks:selected":
          return "Task selected";
        case "chat":
          return "Chat";
        case "chat:thread":
          return "In thread";
        case "habits":
          return "Habits";
        case "habits:selected":
          return "Habit selected";
        case "schedules":
          return "Schedules";
        case "schedules:detail":
          return "In schedule";
        default:
          return ctx;
      }
    })
    .join(", ");
}
