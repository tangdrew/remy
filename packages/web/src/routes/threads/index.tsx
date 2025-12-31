/**
 * Threads Index Route - Thread list view
 * Shows all threads in a sidebar, allows selection to navigate to individual thread
 * Uses client-only rendering because TanStack DB hooks don't support SSR
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useCallback } from "react";
import { useThreads } from "../../store";
import { useMediaQuery } from "../../hooks/use-media-query";
import { cn } from "../../lib/utils";

// Lazy load ThreadSidebar for client-only rendering
const ThreadSidebar = lazy(() =>
	import("../../components/ThreadSidebar").then((mod) => ({
		default: mod.ThreadSidebar,
	})),
);

export const Route = createFileRoute("/threads/")({
	component: ThreadsIndexRoute,
	// Disable SSR for this route since TanStack DB requires client-side rendering
	ssr: false,
});

function ThreadsIndexRoute() {
	const navigate = useNavigate();
	const threads = useThreads();
    const isMobile = !useMediaQuery("(min-width: 768px)");

	const handleSelectThread = useCallback(
		(threadId: string) => {
			if (threadId) {
				navigate({ to: "/threads/$threadId", params: { threadId } });
			}
		},
		[navigate],
	);

	return (
		/* Main Content */
		<div className="flex-1 flex overflow-hidden">
			{/* Thread Sidebar */}
				<div className={cn(
                    "border-r border-border/40 bg-card/30 h-full flex flex-col",
                    isMobile ? "w-full" : "w-80 shrink-0"
                )}>
					<Suspense
						fallback={
							<div className="flex items-center justify-center h-full text-sm text-muted-foreground">
								Loading threads...
							</div>
						}
					>
						<ThreadSidebar onSelectThread={handleSelectThread} />
					</Suspense>
				</div>

				{/* Empty state - prompt to select a thread */}
                {/* Hide on mobile */}
				{!isMobile && (
                    <div className="flex-1 flex items-center justify-center p-8">
                        <div className="text-center space-y-4 max-w-md">
                            <div className="space-y-2">
                                <h2 className="text-2xl font-semibold">Select a Thread</h2>
                                <p className="text-muted-foreground">
                                    {threads.length > 0
                                        ? "Choose a thread from the sidebar to view the conversation"
                                        : "Create a new thread to start a conversation"}
                                </p>
                            </div>
                        </div>
                    </div>
                )}
			</div>
	);
}
