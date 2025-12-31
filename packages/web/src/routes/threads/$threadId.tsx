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
import type { ToolCall } from "../../components/ToolCallBlock";
import {
	type ToolCallInfo,
	type ToolResultInfo,
	useHubEvents,
} from "../../hooks/useHubEvents";
import { SecondarySidebarProvider, SecondarySidebar, useSecondarySidebar } from "@/components/ui/secondary-sidebar";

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

function ThreadSidebarWrapper({ threadId, onSelect }: { threadId: string, onSelect: (id: string) => void }) {
    const { setIsOpen } = useSecondarySidebar();
     const handleSelect = (id: string) => {
          onSelect(id);
          setIsOpen(false);
      };
    return (
        <Suspense
            fallback={
                <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
                    Loading threads...
                </div>
            }
        >
            <ThreadSidebar
                selectedThreadId={threadId}
                onSelectThread={handleSelect}
            />
        </Suspense>
    );
}

function ThreadDetailRoute() {
	const { threadId } = useParams({ from: "/threads/$threadId" });
	const navigate = useNavigate();
	const [streamingContent, setStreamingContent] = useState("");
	const [isStreaming, setIsStreaming] = useState(false);
	const [activeToolCalls, setActiveToolCalls] = useState<ToolCall[]>([]);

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

	// Handle tool call events
	const handleToolCalling = useCallback((info: ToolCallInfo) => {
		setActiveToolCalls((prev) => {
			// Avoid duplicates
			if (prev.some((tc) => tc.callId === info.callId)) {
				return prev;
			}
			return [
				...prev,
				{
					callId: info.callId,
					tool: info.tool,
					status: "calling" as const,
					arguments: info.arguments,
				},
			];
		});
	}, []);

	const handleToolResult = useCallback((info: ToolResultInfo) => {
		setActiveToolCalls((prev) =>
			prev.map((tc) =>
				tc.callId === info.callId
					? {
							...tc,
							status: info.error ? ("error" as const) : ("success" as const),
							result: info.result,
							error: info.error,
						}
					: tc,
			),
		);
	}, []);

	// Handle streaming events from hub
	useHubEvents({
		onStreamingStart: (streamThreadId) => {
			if (streamThreadId === threadId) {
				setStreamingContent("");
				setIsStreaming(true);
				// Don't clear tool calls here - they should persist until user sends a new message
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
		onToolCalling: handleToolCalling,
		onToolResult: handleToolResult,
	});

	return (
        <SecondarySidebarProvider>
            {/* Main Content */}
            <div className="flex-1 flex overflow-hidden">
                {/* Thread Sidebar */}
                    <SecondarySidebar className="w-80 border-r border-border/40 bg-card/30 shrink-0 h-full flex flex-col">
                        <ThreadSidebarWrapper threadId={threadId} onSelect={handleSelectThread} />
                    </SecondarySidebar>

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
                                activeToolCalls={activeToolCalls}
                                onStreamingEnd={() => {
                                    // Clear streaming content after ChatView has refetched
                                    setStreamingContent("");
                                }}
                                onMessageSent={() => {
                                    // Clear tool calls when user sends a new message
                                    setActiveToolCalls([]);
                                }}
                            />
                        </Suspense>
                    </div>
                </div>
        </SecondarySidebarProvider>
	);
}
