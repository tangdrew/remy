/**
 * Thread Detail Route - Individual thread chat view
 * Shows the full chat interface for a specific thread with sidebar
 * Handles streaming, message sending, and real-time updates
 * Uses client-only rendering because TanStack DB hooks don't support SSR
 */

import {
	createFileRoute,
	useNavigate,
	useParams,
} from "@tanstack/react-router";
import { lazy, Suspense, useCallback, useState } from "react";
import { AppLayout } from "../../components/AppLayout";
import { Header } from "../../components/Header";
import { useHubEvents } from "../../hooks/useHubEvents";

// Lazy load components for client-only rendering
const ThreadSidebar = lazy(() =>
	import("../../components/ThreadSidebar").then((mod) => ({
		default: mod.ThreadSidebar,
	})),
);

const ChatView = lazy(() =>
	import("../../components/ChatView").then((mod) => ({
		default: mod.ChatView,
	})),
);

export const Route = createFileRoute("/threads/$threadId")({
	component: ThreadDetailRoute,
	// Disable SSR for this route since TanStack DB requires client-side rendering
	ssr: false,
});

function ThreadDetailRoute() {
	const { threadId } = useParams({ from: "/threads/$threadId" });
	const navigate = useNavigate();
	const [streamingContent, setStreamingContent] = useState("");
	const [isStreaming, setIsStreaming] = useState(false);

	// Handle thread selection from sidebar
	const handleSelectThread = useCallback(
		(newThreadId: string) => {
			if (newThreadId && newThreadId !== threadId) {
				navigate({
					to: "/threads/$threadId",
					params: { threadId: newThreadId },
				});
			}
		},
		[navigate, threadId],
	);

	// Handle streaming events from hub
	useHubEvents({
		onStreamingStart: (streamThreadId) => {
			if (streamThreadId === threadId) {
				setStreamingContent("");
				setIsStreaming(true);
			}
		},
		onStreamingDelta: (streamThreadId, delta) => {
			if (streamThreadId === threadId) {
				setStreamingContent((prev) => prev + delta);
			}
		},
		onStreamingEnd: (streamThreadId) => {
			if (streamThreadId === threadId) {
				setIsStreaming(false);
				// Keep the streaming content visible until ChatView refetches
			}
		},
	});

	return (
		<AppLayout>
			{/* Header */}
			<Header className="bg-background/80 backdrop-blur border-b border-border/40" />

			{/* Main Content */}
			<div className="flex-1 flex overflow-hidden">
				{/* Thread Sidebar */}
				<div className="w-80 border-r border-border/40 bg-card/30 shrink-0 h-full flex flex-col">
					<Suspense
						fallback={
							<div className="flex items-center justify-center h-full text-sm text-muted-foreground">
								Loading threads...
							</div>
						}
					>
						<ThreadSidebar
							selectedThreadId={threadId}
							onSelectThread={handleSelectThread}
						/>
					</Suspense>
				</div>

				{/* Chat View */}
				<div className="flex-1 flex flex-col overflow-hidden">
					<Suspense
						fallback={
							<div className="flex items-center justify-center h-full text-sm text-muted-foreground">
								Loading messages...
							</div>
						}
					>
						<ChatView
							threadId={threadId}
							streamingContent={streamingContent}
							isStreaming={isStreaming}
							onStreamingEnd={() => {
								// Clear streaming content after ChatView has refetched
								setStreamingContent("");
							}}
						/>
					</Suspense>
				</div>
			</div>
		</AppLayout>
	);
}
