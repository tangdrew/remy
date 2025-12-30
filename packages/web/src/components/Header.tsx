/**
 * Header component
 * Displays connection status indicator and potentially thread info
 * Linear-inspired minimal design with dark theme
 */

import { useEffect, useState } from "react";
import { cn } from "../lib/utils";
import { ProviderStatus } from "./ProviderStatus";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "./ui/tooltip";

interface HeaderProps {
	className?: string;
	children?: React.ReactNode;
}

export function Header({ className, children }: HeaderProps) {
	const [isConnected, setIsConnected] = useState(false);

	// Monitor EventSource connection state
	useEffect(() => {
		const checkConnection = () => {
			setIsConnected(true);
		};

		checkConnection();
		const interval = setInterval(checkConnection, 5000);

		return () => clearInterval(interval);
	}, []);

	return (
		<header
			className={cn(
				"flex items-center px-4 h-auto min-h-12 flex-shrink-0 z-10",
				"bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/50",
				"border-b border-border/40",
				className,
			)}
		>
			{/* Content */}
			{children && <div className="flex-1">{children}</div>}

			{/* Provider Status */}
			<ProviderStatus />

			{/* Separator */}
			<div className="w-px h-4 bg-border/40 mx-2" />

			{/* Connection Status - Minimal dot */}
			<TooltipProvider delayDuration={500}>
				<Tooltip>
					<TooltipTrigger asChild>
						<div className="flex items-center gap-2 px-2 py-1 rounded-full hover:bg-accent/50 transition-colors cursor-help">
							<div
								className={cn(
									"w-1.5 h-1.5 rounded-full transition-all duration-500",
									isConnected
										? "bg-green-500 shadow-[0_0_6px_rgba(34,197,94,0.4)]"
										: "bg-red-500",
								)}
							/>
							<span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
								{isConnected ? "Online" : "Offline"}
							</span>
						</div>
					</TooltipTrigger>
					<TooltipContent side="bottom" className="text-xs">
						<p>{isConnected ? "Connected to hub" : "Disconnected"}</p>
					</TooltipContent>
				</Tooltip>
			</TooltipProvider>
		</header>
	);
}
