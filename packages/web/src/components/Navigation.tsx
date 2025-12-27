/**
 * Navigation component
 * Sidebar navigation with links to main app sections
 * Linear-inspired minimal design matching the existing dark theme
 */

import { Link, useRouterState } from "@tanstack/react-router";
import { Calendar, MessageSquare, Network, Users } from "lucide-react";
import { cn } from "../lib/utils";

interface NavItem {
	to: string;
	label: string;
	icon: React.ComponentType<{ className?: string }>;
}

const navItems: NavItem[] = [
	{ to: "/threads", label: "Threads", icon: MessageSquare },
	{ to: "/workers", label: "Workers", icon: Users },
	{ to: "/schedules", label: "Schedules", icon: Calendar },
	{ to: "/topology", label: "Topology", icon: Network },
];

export function Navigation() {
	const router = useRouterState();
	const currentPath = router.location.pathname;

	return (
		<nav className="flex flex-col gap-1 p-2">
			{navItems.map((item) => {
				const Icon = item.icon;
				const isActive =
					currentPath === item.to || currentPath.startsWith(`${item.to}/`);

				return (
					<Link
						key={item.to}
						to={item.to}
						className={cn(
							"flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
							"focus:outline-none focus-visible:ring-1 focus-visible:ring-ring",
							isActive
								? "bg-accent text-accent-foreground"
								: "text-muted-foreground hover:text-foreground hover:bg-accent/50",
						)}
					>
						<Icon className="w-4 h-4 shrink-0" />
						<span>{item.label}</span>
					</Link>
				);
			})}
		</nav>
	);
}
