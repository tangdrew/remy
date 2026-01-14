"use client";

import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { CommandPalette } from "@/components/CommandPalette";
import { QuickCaptureModal } from "@/components/tasks/QuickCaptureModal";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import { useSidebarState } from "@/hooks/use-sidebar-state";
import { AppSidebar } from "./AppSidebar";
import { MainContent } from "./MainContent";
import { TopBar } from "./TopBar";

export function AppLayout({ children }: { children: React.ReactNode }) {
	const navigate = useNavigate();
	const [isCollapsed, setIsCollapsed] = useSidebarState();
	const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
	const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);

	// Register global keyboard shortcuts
	useKeyboardShortcuts({
		onCommandPalette: () => setCommandPaletteOpen(true),
		onQuickCapture: () => setQuickCaptureOpen(true),
		onToday: () => {
			navigate({
				to: "/tasks",
				search: { view: "list" },
			});
		},
		onInbox: () => {
			navigate({
				to: "/tasks",
				search: { view: "list" },
			});
		},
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
			<QuickCaptureModal
				open={quickCaptureOpen}
				onOpenChange={setQuickCaptureOpen}
			/>
		</SidebarProvider>
	);
}
