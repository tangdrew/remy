"use client";

import { Link } from "@tanstack/react-router";
import {
	Activity,
	CheckSquare,
	Clock,
	Cpu,
	Folder,
	MessageSquare,
	Network,
	Plus,
	Settings,
	ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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

const navItems = [
	{
		title: "Chat",
		icon: MessageSquare,
		url: "/chat",
	},
	{
		title: "Tasks",
		icon: CheckSquare,
		url: "/tasks",
	},
	{
		title: "Habits",
		icon: Activity,
		url: "/habits",
	},
	{
		title: "Schedules",
		icon: Clock,
		url: "/schedules",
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

export function AppSidebar() {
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
								<SidebarMenuItem key={item.title}>
									<SidebarMenuButton
										asChild
										tooltip={item.title}
										className="h-11 md:h-8 text-sm font-medium hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
									>
										<Link to={item.url} className="flex items-center gap-2">
											<item.icon className="size-4 opacity-70" />
											<span>{item.title}</span>
										</Link>
									</SidebarMenuButton>
								</SidebarMenuItem>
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
