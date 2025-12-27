/**
 * AppLayout component
 * Provides consistent layout structure with sidebar navigation and main content area
 * Used as a wrapper for all main application routes
 */

import { cn } from "../lib/utils";
import { Navigation } from "./Navigation";

interface AppLayoutProps {
	children: React.ReactNode;
	className?: string;
}

export function AppLayout({ children, className }: AppLayoutProps) {
	return (
		<div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
			{/* Sidebar - Navigation */}
			<aside className="w-[240px] border-r border-border/40 bg-card/30 shrink-0 h-full flex flex-col">
				{/* Branding */}
				<div className="h-12 flex items-center px-4 border-b border-border/40">
					<span className="font-semibold text-sm tracking-tight flex items-center gap-2">
						<div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
							<div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
						</div>
						Remy
					</span>
				</div>

				{/* Navigation links */}
				<div className="flex-1 overflow-y-auto py-2">
					<Navigation />
				</div>
			</aside>

			{/* Main content area */}
			<main
				className={cn(
					"flex-1 flex flex-col h-full overflow-hidden bg-background relative z-0 min-w-0",
					className,
				)}
			>
				{children}
			</main>
		</div>
	);
}
