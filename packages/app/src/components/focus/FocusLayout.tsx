/**
 * FocusLayout - Main layout structure for Focus Mode (Linear-inspired)
 *
 * Structure:
 * - Header (full width)
 * - Main content (center, flexible) - task details + threads
 * - Properties sidebar (right, 256px)
 * - Panel (bottom, expandable for thread conversation)
 */

import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface FocusLayoutProps {
	header: ReactNode;
	main: ReactNode;
	propertiesPanel: ReactNode;
	panel?: ReactNode;
}

export function FocusLayout({
	header,
	main,
	propertiesPanel,
	panel,
}: FocusLayoutProps) {
	return (
		<div className="h-screen flex flex-col bg-background">
			{/* Header */}
			{header}

			{/* Body */}
			<div className="flex-1 flex overflow-hidden">
				{/* Main + Panel */}
				<div className="flex-1 flex flex-col overflow-hidden">
					{/* Main area */}
					<div
						className={cn(
							"flex-1 flex overflow-hidden",
							panel && "flex-none h-1/2",
						)}
					>
						{main}
					</div>

					{/* Expandable panel */}
					{panel && (
						<div className="flex-1 border-t overflow-hidden">{panel}</div>
					)}
				</div>

				{/* Properties sidebar */}
				{propertiesPanel}
			</div>
		</div>
	);
}
