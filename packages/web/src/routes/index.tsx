/**
 * Main chat route - Composes ThreadSidebar, MessageList, and MessageInput
 * Uses client-only rendering because TanStack DB hooks don't support SSR
 */

import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { useHubEvents } from "../hooks/useHubEvents";

// Lazy load components that use TanStack DB hooks to avoid SSR issues
const ThreadSidebar = lazy(() =>
	import("../components/ThreadSidebar").then((m) => ({
		default: m.ThreadSidebar,
	})),
);
const MessageList = lazy(() =>
	import("../components/MessageList").then((m) => ({ default: m.MessageList })),
);
const MessageInput = lazy(() =>
	import("../components/MessageInput").then((m) => ({
		default: m.MessageInput,
	})),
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
		<div className="flex h-full w-full">
			{/* Sidebar with ThreadList */}
			<aside className="w-80 border-r border-border bg-card flex-shrink-0 h-full">
				<Suspense fallback={<SidebarSkeleton />}>
					<ThreadSidebar
						selectedThreadId={selectedThreadId}
						onSelectThread={setSelectedThreadId}
					/>
				</Suspense>
			</aside>

			{/* Main content area with messages and input */}
			<main className="flex-1 flex flex-col h-full overflow-hidden">
				{selectedThreadId ? (
					<Suspense fallback={<ChatSkeleton />}>
						<div className="flex-1 overflow-hidden">
							<MessageList threadId={selectedThreadId} />
						</div>
						<MessageInput threadId={selectedThreadId} />
					</Suspense>
				) : (
					<div className="flex items-center justify-center h-full">
						<div className="text-center text-muted-foreground">
							<h2 className="text-2xl font-semibold mb-2">Welcome to Remy</h2>
							<p>Select a thread or create a new one to start chatting</p>
						</div>
					</div>
				)}
			</main>
		</div>
	);
}

function SidebarSkeleton() {
	return (
		<div className="p-4 space-y-4">
			<div className="h-10 bg-muted animate-pulse rounded" />
			<div className="space-y-2">
				{[1, 2, 3].map((i) => (
					<div key={i} className="h-16 bg-muted animate-pulse rounded" />
				))}
			</div>
		</div>
	);
}

function ChatSkeleton() {
	return (
		<div className="flex-1 flex flex-col p-4">
			<div className="flex-1 space-y-4">
				{[1, 2, 3].map((i) => (
					<div
						key={i}
						className={`h-20 bg-muted animate-pulse rounded max-w-md ${i % 2 === 0 ? "ml-auto" : ""}`}
					/>
				))}
			</div>
			<div className="h-24 bg-muted animate-pulse rounded mt-4" />
		</div>
	);
}
