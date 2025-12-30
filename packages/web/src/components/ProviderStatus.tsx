/**
 * ProviderStatus component
 * Displays the current authentication provider status (Claude Max vs API Key)
 */

import { useEffect, useState } from "react";
import { fetchAuthStatus, type AuthStatus } from "../lib/hub-client";
import { cn } from "../lib/utils";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "./ui/tooltip";

export function ProviderStatus() {
	const [status, setStatus] = useState<AuthStatus | null>(null);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const fetchStatus = async () => {
			try {
				const authStatus = await fetchAuthStatus();
				setStatus(authStatus);
				setError(null);
			} catch (err) {
				setError(err instanceof Error ? err.message : "Failed to fetch");
			}
		};

		fetchStatus();
		// Refresh every 60 seconds
		const interval = setInterval(fetchStatus, 60000);

		return () => clearInterval(interval);
	}, []);

	if (error || !status) {
		return null; // Don't show anything if we can't fetch status
	}

	const isMaxSubscription = status.authMode === "oauth";

	return (
		<TooltipProvider delayDuration={300}>
			<Tooltip>
				<TooltipTrigger asChild>
					<div
						className={cn(
							"flex items-center gap-1.5 px-2 py-1 rounded-full transition-colors cursor-help",
							isMaxSubscription
								? "bg-purple-500/10 hover:bg-purple-500/20"
								: "bg-muted/50 hover:bg-muted",
						)}
					>
						{isMaxSubscription ? (
							<svg
								className="w-3.5 h-3.5 text-purple-400"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="2"
								strokeLinecap="round"
								strokeLinejoin="round"
								aria-hidden="true"
							>
								<path d="M12 2L2 7l10 5 10-5-10-5z" />
								<path d="M2 17l10 5 10-5" />
								<path d="M2 12l10 5 10-5" />
							</svg>
						) : (
							<svg
								className="w-3.5 h-3.5 text-muted-foreground"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="2"
								strokeLinecap="round"
								strokeLinejoin="round"
								aria-hidden="true"
							>
								<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
								<path d="M7 11V7a5 5 0 0 1 10 0v4" />
							</svg>
						)}
						<span
							className={cn(
								"text-[10px] font-medium uppercase tracking-wider",
								isMaxSubscription ? "text-purple-400" : "text-muted-foreground",
							)}
						>
							{status.subscription.label}
						</span>
					</div>
				</TooltipTrigger>
				<TooltipContent side="bottom" className="text-xs">
					<div className="space-y-1">
						<p className="font-medium">
							{isMaxSubscription ? "Claude Max Subscription" : "API Key Authentication"}
						</p>
						<p className="text-muted-foreground">
							Model: {status.modelId}
						</p>
						{isMaxSubscription && (
							<p className="text-purple-400">No per-token costs</p>
						)}
					</div>
				</TooltipContent>
			</Tooltip>
		</TooltipProvider>
	);
}
