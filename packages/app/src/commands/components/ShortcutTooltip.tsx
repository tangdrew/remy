import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { getShortcutParts } from "../shortcuts";
import type { Shortcut } from "../types";

interface ShortcutTooltipProps {
  children: React.ReactNode;
  label: string;
  shortcut?: Shortcut;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
}

export function ShortcutTooltip({
  children,
  label,
  shortcut,
  side = "top",
  align = "center",
  sideOffset = 4,
}: ShortcutTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        className="flex items-center gap-2"
      >
        <span>{label}</span>
        {shortcut && <ShortcutKeys shortcut={shortcut} />}
      </TooltipContent>
    </Tooltip>
  );
}

function ShortcutKeys({ shortcut }: { shortcut: Shortcut }) {
  const parts = getShortcutParts(shortcut);

  return (
    <KbdGroup>
      {parts.map((part, i) => (
        <Kbd key={i}>{part}</Kbd>
      ))}
    </KbdGroup>
  );
}
