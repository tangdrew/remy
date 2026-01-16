/**
 * OrchestratorLayout - Main layout for Orchestrator Mode
 */

import type { ReactNode } from "react";

interface OrchestratorLayoutProps {
	header: ReactNode;
	banner?: ReactNode;
	content: ReactNode;
}

export function OrchestratorLayout({
	header,
	banner,
	content,
}: OrchestratorLayoutProps) {
	return (
		<div className="h-screen flex flex-col bg-background">
			{header}
			{banner}
			<div className="flex-1 overflow-hidden">{content}</div>
		</div>
	);
}
