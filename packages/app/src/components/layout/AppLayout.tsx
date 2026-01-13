"use client";

import { useState } from "react";
import { CommandPalette } from "@/components/CommandPalette";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useSidebarState } from "@/hooks/use-sidebar-state";
import { AppSidebar } from "./AppSidebar";
import { MainContent } from "./MainContent";
import { TopBar } from "./TopBar";

export function AppLayout({ children }: { children: React.ReactNode }) {
	const [isCollapsed, setIsCollapsed] = useSidebarState();
	const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

	// Register global keyboard shortcuts
	useKeyboardShortcuts({
		onCommandPalette: () => setCommandPaletteOpen(true),
	});

	return (
		<SidebarProvider
			defaultOpen={!isCollapsed}
			onOpenChange={(open) => setIsCollapsed(!open)}
		>
			<AppSidebar />
			<div className="flex min-h-screen w-full flex-col">
				<TopBar />
				<MainContent>{children}</MainContent>
			</div>
			<CommandPalette
				open={commandPaletteOpen}
				onOpenChange={setCommandPaletteOpen}
			/>
		</SidebarProvider>
	);
}
