/**
 * Main chat route - Composes ThreadSidebar and ChatView in a Linear-style layout
 * Uses client-only rendering because TanStack DB hooks don't support SSR
 */

import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { Header } from "../components/Header";
import { useHubEvents } from "../hooks/useHubEvents";
import { cn } from "../lib/utils";

// Lazy load components that use TanStack DB hooks to avoid SSR issues
const ThreadSidebar = lazy(() =>
	import("../components/ThreadSidebar").then((m) => ({
		default: m.ThreadSidebar,
	})),
);
const ChatView = lazy(() =>
	import("../components/ChatView").then((m) => ({ default: m.ChatView })),
);

export const Route = createFileRoute("/")({
	component: IndexRoute,
	// Disable SSR for this route since TanStack DB requires client-side rendering
	ssr: false,
});

function IndexRoute() {
	const [selectedThreadId, setSelectedThreadId] = useState<string | undefined>(
		undefined,
	);

	// Connect to hub SSE stream and update store
	useHubEvents();

	return (
		<div className="flex h-full w-full bg-background text-foreground overflow-hidden">
			{/* Sidebar - Full height */}
			<aside className="w-[260px] border-r border-border/40 bg-card/30 shrink-0 h-full flex flex-col">
				{/* Sidebar Title Area */}
				<div className="h-12 flex items-center px-4 border-b border-transparent">
					<span className="font-semibold text-sm tracking-tight flex items-center gap-2">
						<div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
							<div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
						</div>
						Remy
					</span>
				</div>
				
				<div className="flex-1 overflow-hidden">
					<Suspense fallback={<SidebarSkeleton />}>
						<ThreadSidebar
							selectedThreadId={selectedThreadId}
							onSelectThread={setSelectedThreadId}
							className="bg-transparent" 
						/>
					</Suspense>
				</div>
			</aside>

			{/* Main content area */}
			<main className="flex-1 flex flex-col h-full overflow-hidden bg-background relative z-0 min-w-0">
				{/* Top Header / Context Bar */}
				<Header className="bg-background/80 backdrop-blur border-b border-border/40" />

				<div className="flex-1 overflow-hidden relative">
					{selectedThreadId ? (
						<Suspense fallback={<ChatSkeleton />}>
							<ChatView threadId={selectedThreadId} />
						</Suspense>
					) : (
						<div className="flex flex-col items-center justify-center h-full text-center p-8 space-y-4 animate-in fade-in duration-500">
							<div className="p-6 rounded-2xl bg-accent/10 border border-accent/20 shadow-sm">
								<h2 className="text-xl font-medium mb-2 tracking-tight">Welcome to Remy</h2>
								<p className="text-sm text-muted-foreground max-w-xs mx-auto">
									Select a thread from the sidebar or create a new one to start chatting.
								</p>
							</div>
						</div>
					)}
				</div>
			</main>
		</div>
	);
}

function SidebarSkeleton() {
	return (
		<div className="p-3 space-y-4">
			<div className="h-8 bg-muted/50 animate-pulse rounded-md" />
			<div className="space-y-2 pt-2">
				{[1, 2, 3, 4].map((i) => (
					<div key={i} className="h-12 bg-muted/30 animate-pulse rounded-md" />
				))}
			</div>
		</div>
	);
}

function ChatSkeleton() {
	return (
		<div className="flex-1 flex flex-col p-6 max-w-3xl mx-auto w-full">
			<div className="flex-1 space-y-8">
				{[1, 2, 3].map((i) => (
					<div
						key={i}
						className={`flex flex-col gap-2 ${i % 2 === 0 ? "items-end" : "items-start"}`}
					>
						<div className="h-4 w-24 bg-muted/50 animate-pulse rounded" />
						<div className={`h-16 w-3/4 bg-muted/30 animate-pulse rounded-2xl ${i % 2 === 0 ? "rounded-tr-none" : "rounded-tl-none"}`} />
					</div>
				))}
			</div>
			<div className="h-12 bg-muted/30 animate-pulse rounded-xl mt-8" />
		</div>
	);
}
