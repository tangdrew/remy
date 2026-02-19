"use client";

import { useCallback, useEffect } from "react";
import {
	CommandContextProvider,
	CommandPalette,
	KeyboardShortcutsDialog,
	useCommandContext,
	useKeyboardShortcuts,
} from "@/commands";
import { QuickCaptureModal } from "@/components/tasks/QuickCaptureModal";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useSidebarState } from "@/hooks/use-sidebar-state";
import { AppSidebar } from "./AppSidebar";
import { MainContent } from "./MainContent";
import { TopBar } from "./TopBar";

export function AppLayout({ children }: { children: React.ReactNode }) {
	const [isCollapsed, setIsCollapsed] = useSidebarState();

	const toggleSidebar = useCallback(() => {
		setIsCollapsed((prev) => !prev);
	}, [setIsCollapsed]);

	return (
		<SidebarProvider
			open={!isCollapsed}
			onOpenChange={(open) => setIsCollapsed(!open)}
		>
			<CommandContextProvider onToggleSidebar={toggleSidebar}>
				<AppLayoutInner>{children}</AppLayoutInner>
			</CommandContextProvider>
		</SidebarProvider>
	);
}

function AppLayoutInner({ children }: { children: React.ReactNode }) {
	const { activeModal, openModal, closeModal } = useCommandContext();

	// Register global keyboard shortcuts
	useKeyboardShortcuts();

	// Register service worker for push notifications (passive — no permission request)
	useEffect(() => {
		if ("serviceWorker" in navigator) {
			navigator.serviceWorker.register("/sw.js").catch(() => {
				// SW registration failed — push notifications won't work but app is fine
			});
		}
	}, []);

	return (
		<>
			<AppSidebar />
			<div className="flex min-h-screen w-full flex-col">
				<TopBar />
				<MainContent>{children}</MainContent>
			</div>

			{/* Command Palette */}
			<CommandPalette
				open={activeModal === "command-palette"}
				onOpenChange={(open) => {
					if (open) {
						openModal("command-palette");
					} else {
						closeModal();
					}
				}}
			/>

			{/* Quick Capture Modal */}
			<QuickCaptureModal
				open={activeModal === "quick-capture"}
				onOpenChange={(open) => {
					if (open) {
						openModal("quick-capture");
					} else {
						closeModal();
					}
				}}
			/>

			{/* Keyboard Shortcuts Help Dialog */}
			<KeyboardShortcutsDialog
				open={activeModal === "keyboard-shortcuts"}
				onOpenChange={(open) => {
					if (open) {
						openModal("keyboard-shortcuts");
					} else {
						closeModal();
					}
				}}
			/>
		</>
	);
}
