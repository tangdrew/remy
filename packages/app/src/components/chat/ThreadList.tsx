/**
 * ThreadList - Groups threads by status and renders ThreadCards
 */

import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import type { Thread } from "@/types/thread";
import { ThreadCard } from "./ThreadCard";

export type ThreadFilter = "all" | "active" | "archived";

interface ThreadListProps {
	threads: Thread[];
	onArchive: (threadId: string) => void;
	onDelete: (threadId: string) => void;
	filter?: ThreadFilter;
	onFilterChange?: (filter: ThreadFilter) => void;
}

export function ThreadList({
	threads,
	onArchive,
	onDelete,
	filter = "all",
	onFilterChange,
}: ThreadListProps) {
	// Filter threads based on selected filter
	const filteredThreads = threads.filter((thread) => {
		if (filter === "all") return true;
		if (filter === "active") return thread.status === "active";
		if (filter === "archived")
			return thread.status === "archived" || thread.status === "resolved";
		return true;
	});

	// Group filtered threads by status
	const activeThreads = filteredThreads.filter((t) => t.status === "active");
	const archivedThreads = filteredThreads.filter(
		(t) => t.status === "archived" || t.status === "resolved",
	);

	// Determine which sections to show based on filter
	const showActive = filter === "all" || filter === "active";
	const showArchived = filter === "all" || filter === "archived";

	return (
		<div className="space-y-4">
			{onFilterChange && (
				<div className="flex items-center gap-2">
					<span className="text-xs font-medium text-muted-foreground">
						Filter:
					</span>
					<Select value={filter} onValueChange={onFilterChange}>
						<SelectTrigger size="sm" className="w-32">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">All</SelectItem>
							<SelectItem value="active">Active</SelectItem>
							<SelectItem value="archived">Archived</SelectItem>
						</SelectContent>
					</Select>
				</div>
			)}

			<div className="space-y-8">
				{showActive && activeThreads.length > 0 && (
					<div className="space-y-1">
						<h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 pl-1">
							Active Threads
						</h2>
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

				{showArchived && archivedThreads.length > 0 && (
					<div className="space-y-1">
						<h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 pl-1">
							Archived
						</h2>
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

				{filteredThreads.length === 0 && (
					<div className="text-center py-12">
						<p className="text-muted-foreground">
							{filter === "all"
								? "No threads yet. Start a new conversation!"
								: `No ${filter} threads.`}
						</p>
					</div>
				)}
			</div>
		</div>
	);
}
