"use client";

import { Link } from "@tanstack/react-router";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Calendar,
  CheckCircle2,
  CheckSquare,
  Clock,
  Cpu,
  Folder,
  Inbox,
  Layers,
  ListTodo,
  MessageSquare,
  Network,
  Pause,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useTasks } from "@/hooks/use-tasks";

interface NavItem {
  title: string;
  icon: LucideIcon;
  url: string;
  shortcut?: { prefix: string; key: string }; // G-prefix shortcut
}

const navItems: NavItem[] = [
  {
    title: "Chat",
    icon: MessageSquare,
    url: "/chat",
    shortcut: { prefix: "G", key: "C" },
  },
  {
    title: "Tasks",
    icon: CheckSquare,
    url: "/tasks",
    shortcut: { prefix: "G", key: "A" },
  },
  {
    title: "Orchestrate",
    icon: Layers,
    url: "/orchestrate",
    shortcut: { prefix: "G", key: "O" },
  },
  {
    title: "Habits",
    icon: Activity,
    url: "/habits",
    shortcut: { prefix: "G", key: "H" },
  },
  {
    title: "Schedules",
    icon: Clock,
    url: "/schedules",
    shortcut: { prefix: "G", key: "S" },
  },
  {
    title: "Workers",
    icon: Cpu,
    url: "/workers",
  },
  {
    title: "Approvals",
    icon: ShieldCheck,
    url: "/approvals",
  },
  {
    title: "Files",
    icon: Folder,
    url: "/files",
    shortcut: { prefix: "G", key: "F" },
  },
  {
    title: "Topology",
    icon: Network,
    url: "/topology",
  },
  {
    title: "Settings",
    icon: Settings,
    url: "/settings",
  },
];

interface TaskNavItem extends NavItem {
  count: number;
}

/**
 * Linear-style tooltip content with keyboard shortcut
 */
function NavTooltipContent({
  label,
  shortcut,
}: {
  label: string;
  shortcut?: { prefix: string; key: string };
}) {
  return (
    <div className="flex items-center gap-3">
      <span>{label}</span>
      {shortcut && (
        <span className="flex items-center gap-1 text-xs">
          <Kbd>{shortcut.prefix}</Kbd>
          <span className="text-[10px] opacity-60">then</span>
          <Kbd>{shortcut.key}</Kbd>
        </span>
      )}
    </div>
  );
}

/**
 * Navigation item with Linear-style tooltip
 */
function NavMenuItem({ item, children }: { item: NavItem; children: React.ReactNode }) {
  return (
    <SidebarMenuItem>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <SidebarMenuButton
            asChild
            className="h-11 md:h-8 text-sm font-medium hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
          >
            <Link to={item.url} className="flex items-center gap-2">
              <item.icon className="size-4 opacity-70" />
              <span>{item.title}</span>
              {children}
            </Link>
          </SidebarMenuButton>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={8}>
          <NavTooltipContent
            label={`Go to ${item.title}`}
            shortcut={item.shortcut}
          />
        </TooltipContent>
      </Tooltip>
    </SidebarMenuItem>
  );
}

export function AppSidebar() {
  const { getTasksByStatus, tasks } = useTasks();

  // Calculate task counts
  const taskCounts = {
    today: getTasksByStatus("today").filter((t) => !t.completed).length,
    inbox: getTasksByStatus("inbox").filter((t) => !t.completed).length,
    upcoming: getTasksByStatus("upcoming").filter((t) => !t.completed).length,
    anytime: getTasksByStatus("anytime").filter((t) => !t.completed).length,
    someday: getTasksByStatus("someday").filter((t) => !t.completed).length,
    waiting: getTasksByStatus("waiting").filter((t) => !t.completed).length,
    completed: tasks.filter((t) => t.completed).length,
  };

  const taskNavItems: TaskNavItem[] = [
    {
      title: "Today",
      icon: Sun,
      url: "/tasks/today",
      count: taskCounts.today,
      shortcut: { prefix: "G", key: "T" },
    },
    {
      title: "Inbox",
      icon: Inbox,
      url: "/tasks/inbox",
      count: taskCounts.inbox,
      shortcut: { prefix: "G", key: "I" },
    },
    {
      title: "Upcoming",
      icon: Calendar,
      url: "/tasks/upcoming",
      count: taskCounts.upcoming,
    },
    {
      title: "Anytime",
      icon: ListTodo,
      url: "/tasks/anytime",
      count: taskCounts.anytime,
    },
    {
      title: "Someday",
      icon: Clock,
      url: "/tasks/someday",
      count: taskCounts.someday,
    },
    {
      title: "Waiting",
      icon: Pause,
      url: "/tasks/waiting",
      count: taskCounts.waiting,
    },
    {
      title: "Completed",
      icon: CheckCircle2,
      url: "/tasks/completed",
      count: taskCounts.completed,
    },
  ];

  return (
    <Sidebar collapsible="icon" className="border-r border-border bg-sidebar">
      <SidebarContent className="gap-0">
        <SidebarGroup className="pt-2 pb-0">
          <SidebarGroupLabel className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-mono">
            Navigation
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {navItems.map((item) => (
                <NavMenuItem key={item.title} item={item}>
                  {null}
                </NavMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="pt-2 pb-0">
          <SidebarGroupLabel className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-mono">
            Tasks
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu className="gap-1">
              {taskNavItems.map((item) => (
                <NavMenuItem key={item.title} item={item}>
                  {item.count > 0 && (
                    <Badge
                      variant="secondary"
                      className="ml-auto h-5 w-auto min-w-5 px-1 text-xs"
                    >
                      {item.count}
                    </Badge>
                  )}
                </NavMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup className="pt-4">
          <SidebarGroupLabel className="text-[10px] uppercase tracking-wider text-muted-foreground/70 font-mono">
            Threads
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <Button
                  variant="outline"
                  className="w-full justify-start gap-2 h-11 md:h-8 text-xs font-medium border-dashed border-border/60 hover:border-border hover:bg-sidebar-accent"
                  size="sm"
                >
                  <Plus className="size-3.5" />
                  <span>New Thread</span>
                </Button>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t border-border/50 p-2">
        <div className="flex items-center gap-2 px-2 py-1 text-xs text-muted-foreground/50 font-mono">
          <div className="size-1.5 rounded-full bg-green-500/50" />
          <p className="group-data-[collapsible=icon]:hidden">Remy v0.1.0</p>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
