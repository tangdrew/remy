/**
 * ThreadSidebar component
 * Displays a list of threads with real-time updates via SSE
 */

import { Plus } from "lucide-react";
import { useState } from "react";
import { createThread } from "../lib/hub-client";
import { cn } from "../lib/utils";
import { useThreads } from "../store";
import { ThreadItem } from "./ThreadItem";

interface ThreadSidebarProps {
	selectedThreadId?: string;
	onSelectThread?: (threadId: string) => void;
	className?: string;
}

export function ThreadSidebar({
	selectedThreadId,
	onSelectThread,
	className,
}: ThreadSidebarProps) {
	const threads = useThreads();
	const [isCreating, setIsCreating] = useState(false);

	const handleNewThread = async () => {
		if (isCreating) return;

		try {
			setIsCreating(true);
			// Use typed createThread helper from hub-client
			// This sends message.send with empty content to create thread only
			await createThread();
		} catch (error) {
			console.error("Failed to create thread:", error);
		} finally {
			setIsCreating(false);
		}
	};

	const handleSelectThread = (threadId: string) => {
		onSelectThread?.(threadId);
	};

	// Sort threads by most recent first (with defensive date handling)
	const sortedThreads = [...threads].sort((a, b) => {
		const aTime = a.createdAt?.getTime?.() ?? 0;
		const bTime = b.createdAt?.getTime?.() ?? 0;
		// Handle NaN from invalid dates
		const aValid = !isNaN(aTime) ? aTime : 0;
		const bValid = !isNaN(bTime) ? bTime : 0;
		return bValid - aValid;
	});

	return (
		<div className={cn("flex flex-col h-full", className)}>
			{/* Header with New Thread button */}
			<div className="p-4 border-b border-border">
				<button
					type="button"
					onClick={handleNewThread}
					disabled={isCreating}
					className={cn(
						"w-full flex items-center justify-center gap-2",
						"px-4 py-2 rounded-lg",
						"bg-primary text-primary-foreground",
						"hover:bg-primary/90",
						"focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
						"disabled:opacity-50 disabled:cursor-not-allowed",
						"transition-colors",
					)}
				>
					<Plus className="w-4 h-4" />
					<span className="font-medium">
						{isCreating ? "Creating..." : "New Thread"}
					</span>
				</button>
			</div>

			{/* Thread list */}
			<div className="flex-1 overflow-y-auto p-2">
				{sortedThreads.length === 0 ? (
					<div className="flex items-center justify-center h-full p-4">
						<p className="text-sm text-muted-foreground text-center">
							No threads yet.
							<br />
							Click "New Thread" to start.
						</p>
					</div>
				) : (
					<div className="space-y-1">
						{sortedThreads.map((thread) => (
							<ThreadItem
								key={thread.id}
								thread={thread}
								isSelected={thread.id === selectedThreadId}
								onSelect={handleSelectThread}
							/>
						))}
					</div>
				)}
			</div>
		</div>
	);
}
