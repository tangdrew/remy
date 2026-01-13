/**
 * ThreadList - Groups threads by status and renders ThreadCards
 */

import type { Thread } from "@/types/thread";
import { ThreadCard } from "./ThreadCard";

interface ThreadListProps {
	threads: Thread[];
	onArchive: (threadId: string) => void;
	onDelete: (threadId: string) => void;
}

export function ThreadList({ threads, onArchive, onDelete }: ThreadListProps) {
	const activeThreads = threads.filter((t) => t.status === "active");
	const archivedThreads = threads.filter(
		(t) => t.status === "archived" || t.status === "resolved",
	);

	return (
		<div className="space-y-8">
			{activeThreads.length > 0 && (
				<div className="space-y-1">
					<h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 pl-1">Active Threads</h2>
					<div className="space-y-0">
						{activeThreads.map((thread) => (
							<ThreadCard
								key={thread.id}
								thread={thread}
								onArchive={onArchive}
								onDelete={onDelete}
							/>
						))}
					</div>
				</div>
			)}

			{archivedThreads.length > 0 && (
				<div className="space-y-1">
					<h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 pl-1">Archived</h2>
					<div className="space-y-0">
						{archivedThreads.map((thread) => (
							<ThreadCard
								key={thread.id}
								thread={thread}
								onArchive={onArchive}
								onDelete={onDelete}
							/>
						))}
					</div>
				</div>
			)}

			{threads.length === 0 && (
				<div className="text-center py-12">
					<p className="text-muted-foreground">
						No threads yet. Start a new conversation!
					</p>
				</div>
			)}
		</div>
	);
}
