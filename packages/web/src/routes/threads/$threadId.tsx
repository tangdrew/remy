/**
 * Thread Detail Route - Individual thread chat view
 * Shows the full chat interface for a specific thread with sidebar
 * Uses client-only rendering because Zero requires client-side IndexedDB
 *
 * Streaming is handled at the MessageBubble level via useMessageStream hook.
 * Zero sync provides instant local updates for message creation.
 */

import {
	createFileRoute,
	useNavigate,
	useParams,
} from "@tanstack/react-router";
import { lazy, Suspense, useCallback } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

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
	// Disable SSR for this route since Zero requires client-side IndexedDB
	ssr: false,
});

function ThreadDetailRoute() {
	const { threadId } = useParams({ from: "/threads/$threadId" });
	const navigate = useNavigate();
	const isMobile = !useMediaQuery("(min-width: 768px)");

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

	return (
		/* Main Content */
		<div className="flex-1 flex overflow-hidden">
			{/* Thread Sidebar - Hidden on Mobile in Detail View */}
			{!isMobile && (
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
			)}

			{/* Chat View */}
			<div className="flex-1 flex flex-col overflow-hidden">
				<Suspense
					fallback={
						<div className="flex items-center justify-center h-full text-sm text-muted-foreground">
							Loading messages...
						</div>
					}
				>
					<ChatView threadId={threadId} />
				</Suspense>
			</div>
		</div>
	);
}
