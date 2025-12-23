import { Link, useMatches } from "@tanstack/react-router";
import {
	ChevronRight,
	Moon,
	Settings,
	Sun,
	Wifi,
	WifiOff,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type RouteMatch = {
	pathname: string;
	params: Record<string, string>;
	routeId: string;
};

/**
 * Generate breadcrumb items from route matches
 */
function getBreadcrumbs(matches: RouteMatch[]) {
	const breadcrumbs: Array<{ label: string; path: string }> = [];

	// Start with home
	breadcrumbs.push({ label: "Home", path: "/" });

	for (const match of matches) {
		const { pathname, params } = match;

		// Skip root route
		if (pathname === "/") continue;

		// Handle specific routes
		if (pathname.startsWith("/threads/")) {
			breadcrumbs.push({ label: "Threads", path: "/" });
			if (params.threadId) {
				breadcrumbs.push({
					label: `Thread ${params.threadId.slice(0, 8)}...`,
					path: pathname,
				});
			}
		} else if (pathname === "/schedules") {
			breadcrumbs.push({ label: "Schedules", path: "/schedules" });
		} else if (pathname.startsWith("/demo")) {
			breadcrumbs.push({ label: "Demo", path: pathname });
		}
	}

	return breadcrumbs;
}

/**
 * Theme management hook
 */
function useTheme() {
	const [theme, setTheme] = useState<"light" | "dark">("light");

	useEffect(() => {
		// Check localStorage on mount
		const stored = localStorage.getItem("theme");
		if (stored === "dark" || stored === "light") {
			setTheme(stored);
			document.documentElement.classList.toggle("dark", stored === "dark");
		} else {
			// Check system preference
			const prefersDark = window.matchMedia(
				"(prefers-color-scheme: dark)",
			).matches;
			const systemTheme = prefersDark ? "dark" : "light";
			setTheme(systemTheme);
			document.documentElement.classList.toggle("dark", prefersDark);
		}
	}, []);

	const toggleTheme = () => {
		const newTheme = theme === "light" ? "dark" : "light";
		setTheme(newTheme);
		localStorage.setItem("theme", newTheme);
		document.documentElement.classList.toggle("dark", newTheme === "dark");
	};

	return { theme, toggleTheme };
}

/**
 * Connection status hook
 * Monitors EventSource connection via performance/network checks
 */
function useConnectionStatus() {
	const [isConnected, setIsConnected] = useState(true);

	useEffect(() => {
		// Simple online/offline detection
		const handleOnline = () => setIsConnected(true);
		const handleOffline = () => setIsConnected(false);

		window.addEventListener("online", handleOnline);
		window.addEventListener("offline", handleOffline);

		// Initial state
		setIsConnected(navigator.onLine);

		return () => {
			window.removeEventListener("online", handleOnline);
			window.removeEventListener("offline", handleOffline);
		};
	}, []);

	return isConnected;
}

export function Header() {
	const matches = useMatches() as unknown as RouteMatch[];
	const breadcrumbs = getBreadcrumbs(matches);
	const { theme, toggleTheme } = useTheme();
	const isConnected = useConnectionStatus();

	return (
		<header className="h-14 border-b flex items-center justify-between px-4 bg-background">
			{/* Left: Breadcrumbs */}
			<nav className="flex items-center gap-2 flex-1 min-w-0">
				{breadcrumbs.map((crumb, index) => (
					<div key={crumb.path} className="flex items-center gap-2">
						{index > 0 && (
							<ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />
						)}
						{index === breadcrumbs.length - 1 ? (
							<span className="text-sm font-medium truncate">
								{crumb.label}
							</span>
						) : (
							<Link
								to={crumb.path}
								className="text-sm text-muted-foreground hover:text-foreground transition-colors truncate"
							>
								{crumb.label}
							</Link>
						)}
					</div>
				))}
			</nav>

			{/* Right: Controls */}
			<div className="flex items-center gap-2 flex-shrink-0">
				{/* Connection Status */}
				<Badge
					variant={isConnected ? "default" : "destructive"}
					className="gap-1.5"
				>
					{isConnected ? (
						<>
							<Wifi className="h-3 w-3" />
							Connected
						</>
					) : (
						<>
							<WifiOff className="h-3 w-3" />
							Offline
						</>
					)}
				</Badge>

				{/* Theme Toggle */}
				<Button
					variant="ghost"
					size="icon"
					onClick={toggleTheme}
					aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
				>
					{theme === "light" ? (
						<Moon className="h-5 w-5" />
					) : (
						<Sun className="h-5 w-5" />
					)}
				</Button>

				{/* Settings Dropdown */}
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button variant="ghost" size="icon" aria-label="Settings">
							<Settings className="h-5 w-5" />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end" className="w-56">
						<DropdownMenuLabel>Settings</DropdownMenuLabel>
						<DropdownMenuSeparator />
						<DropdownMenuItem onClick={toggleTheme}>
							{theme === "light" ? (
								<>
									<Moon className="mr-2 h-4 w-4" />
									<span>Dark mode</span>
								</>
							) : (
								<>
									<Sun className="mr-2 h-4 w-4" />
									<span>Light mode</span>
								</>
							)}
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem>
							<span className="text-xs text-muted-foreground">
								Version 0.1.0
							</span>
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</header>
	);
}
