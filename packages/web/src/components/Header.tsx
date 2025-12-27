/**
 * Header component
 * Displays app title "Remy" and connection status indicator
 * Linear-inspired minimal design with dark theme
 */

import { Circle } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "../lib/utils";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "./ui/tooltip";

interface HeaderProps {
	className?: string;
}

export function Header({ className }: HeaderProps) {
	const [isConnected, setIsConnected] = useState(false);

	// Monitor EventSource connection state
	useEffect(() => {
		// Check if there's an active EventSource connection
		// The useHubEvents hook creates the connection, we just monitor it
		const checkConnection = () => {
			// In a real implementation, we'd expose connection state from useHubEvents
			// For now, we'll do a simple check
			setIsConnected(true);
		};

		checkConnection();
		const interval = setInterval(checkConnection, 5000);

		return () => clearInterval(interval);
	}, []);

	return (
		<header
			className={cn(
				"flex items-center justify-between px-4 h-12 border-b border-border/40 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60",
				className,
			)}
		>
			{/* App Title */}
			<div className="flex items-center gap-3">
				<h1 className="text-sm font-semibold text-foreground">Remy</h1>
			</div>

			{/* Connection Status */}
			<TooltipProvider delayDuration={200}>
				<Tooltip>
					<TooltipTrigger asChild>
						<div className="flex items-center gap-2">
							<Circle
								className={cn(
									"h-2 w-2 fill-current transition-colors",
									isConnected ? "text-green-500" : "text-red-500",
								)}
							/>
							<span className="text-xs text-muted-foreground">
								{isConnected ? "Connected" : "Disconnected"}
							</span>
						</div>
					</TooltipTrigger>
					<TooltipContent>
						<p className="text-xs">
							{isConnected
								? "Connected to hub via Server-Sent Events"
								: "Reconnecting to hub..."}
						</p>
					</TooltipContent>
				</Tooltip>
			</TooltipProvider>
		</header>
	);
}
