"use client";

import { Link } from "@tanstack/react-router";
import { Moon, Search, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ShortcutTooltip, useCommandContext } from "@/commands";

export function TopBar() {
  const { theme, setTheme } = useTheme();
  const { openModal } = useCommandContext();

  return (
    <header className="border-border bg-background/95 supports-[backdrop-filter]:bg-background/60 flex h-14 md:h-12 items-center justify-between border-b px-3 backdrop-blur">
      <div className="flex items-center gap-2 md:gap-2">
        <ShortcutTooltip
          label="Toggle Sidebar"
          shortcut={{ key: "b", meta: true }}
          side="bottom"
        >
          <SidebarTrigger className="-ml-1 h-11 w-11 md:h-auto md:w-auto" />
        </ShortcutTooltip>
        <div className="flex items-center gap-2">
          <Link
            to="/"
            className="text-sm font-medium tracking-tight hover:text-primary transition-colors"
          >
            Remy
          </Link>
          <span className="text-muted-foreground text-sm">/</span>
          <span className="text-muted-foreground text-sm">Assistant</span>
        </div>
      </div>

      <div className="flex flex-1 justify-center max-w-xl mx-auto px-4">
        <Button
          variant="outline"
          size="sm"
          className="text-muted-foreground h-11 md:h-8 w-full justify-start gap-2 bg-muted/50 border-transparent hover:bg-muted"
          onClick={() => openModal("command-palette")}
        >
          <Search className="size-3.5" />
          <span className="text-xs">Search...</span>
          <kbd className="bg-background border-border ml-auto rounded border px-1 py-0.5 text-[10px] font-mono font-medium opacity-100">
            ⌘K
          </kbd>
        </Button>
      </div>

      <div className="flex items-center gap-2 md:gap-1">
        <ShortcutTooltip label="Toggle Theme" side="bottom">
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 md:h-8 md:w-8"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          >
            <Sun className="size-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute size-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            <span className="sr-only">Toggle theme</span>
          </Button>
        </ShortcutTooltip>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="relative h-11 w-11 md:h-8 md:w-8 rounded-full"
            >
              <Avatar className="h-7 w-7 md:h-6 md:w-6">
                <AvatarImage src="" alt="User" />
                <AvatarFallback className="text-[10px]">U</AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem>Profile</DropdownMenuItem>
            <DropdownMenuItem>Settings</DropdownMenuItem>
            <DropdownMenuItem>Sign out</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
