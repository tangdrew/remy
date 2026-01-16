/**
 * ThreadGrid - Displays threads in a grid layout with status grouping
 */

import { cn } from "@/lib/utils";
import { ThreadCard } from "./ThreadCard";
import type { Thread } from "@/types/thread";

interface ThreadGridProps {
	threads: Thread[];
	activeThreads: Thread[];
	waitingThreads: Thread[];
	completedThreads: Thread[];
	selectedThreadId: string | null;
	onSelectThread: (id: string | null) => void;
}

export function ThreadGrid({
	threads,
	activeThreads,
	waitingThreads,
	completedThreads,
	selectedThreadId,
	onSelectThread,
}: ThreadGridProps) {
	if (threads.length === 0) {
		return (
			<div className="flex items-center justify-center h-full">
				<div className="text-center">
					<p className="text-muted-foreground mb-2">No threads yet</p>
					<p className="text-sm text-muted-foreground">
						Click "New Thread" to start working on this task with AI assistance
					</p>
				</div>
			</div>
		);
	}

	return (
		<div className="p-4 space-y-6">
			{/* Waiting threads first (need attention) */}
			{waitingThreads.length > 0 && (
				<ThreadSection
					title="Needs Input"
					threads={waitingThreads}
					selectedThreadId={selectedThreadId}
					onSelectThread={onSelectThread}
					variant="warning"
				/>
			)}

			{/* Active threads */}
			{activeThreads.length > 0 && (
				<ThreadSection
					title="Active"
					threads={activeThreads}
					selectedThreadId={selectedThreadId}
					onSelectThread={onSelectThread}
				/>
			)}

			{/* Completed threads */}
			{completedThreads.length > 0 && (
				<ThreadSection
					title="Completed"
					threads={completedThreads}
					selectedThreadId={selectedThreadId}
					onSelectThread={onSelectThread}
					variant="muted"
				/>
			)}
		</div>
	);
}

interface ThreadSectionProps {
	title: string;
	threads: Thread[];
	selectedThreadId: string | null;
	onSelectThread: (id: string | null) => void;
	variant?: "default" | "warning" | "muted";
}

function ThreadSection({
	title,
	threads,
	selectedThreadId,
	onSelectThread,
	variant = "default",
}: ThreadSectionProps) {
	return (
		<div>
			<h3
				className={cn(
					"text-sm font-medium mb-3",
					variant === "warning" && "text-orange-600 dark:text-orange-400",
					variant === "muted" && "text-muted-foreground",
				)}
			>
				{title} ({threads.length})
			</h3>
			<div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
				{threads.map((thread) => (
					<ThreadCard
						key={thread.id}
						thread={thread}
						isSelected={thread.id === selectedThreadId}
						onClick={() =>
							onSelectThread(thread.id === selectedThreadId ? null : thread.id)
						}
					/>
				))}
			</div>
		</div>
	);
}
