/**
 * TaskDetailsLayout - Main layout structure for Task Details page (Linear-inspired)
 *
 * Structure:
 * - Header (full width)
 * - Main content (center, flexible) - task details + threads
 * - Properties sidebar (right, 256px)
 * - Panel (bottom, expandable for thread conversation)
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface TaskDetailsLayoutProps {
	header: ReactNode;
	main: ReactNode;
	propertiesPanel: ReactNode;
	panel?: ReactNode;
}

export function TaskDetailsLayout({
	header,
	main,
	propertiesPanel,
	panel,
}: TaskDetailsLayoutProps) {
	return (
		<div className="h-screen flex flex-col bg-background">
			{/* Header */}
			{header}

			{/* Body */}
			<div className="flex-1 flex overflow-hidden min-h-0">
				{/* Main + Panel */}
				<div className="flex-1 flex flex-col overflow-hidden min-h-0">
					{/* Main area */}
					<div
						className={cn(
							"flex-1 flex overflow-hidden min-h-0",
							panel && "flex-none h-1/2",
						)}
					>
						{main}
					</div>

					{/* Expandable panel */}
					{panel && (
						<div className="flex-1 border-t overflow-hidden min-h-0">
							{panel}
						</div>
					)}
				</div>

				{/* Properties sidebar */}
				{propertiesPanel}
			</div>
		</div>
	);
}
