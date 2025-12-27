/**
 * ThreadSidebar component
 * Displays a list of threads with real-time updates via SSE
 * Features: search, date grouping (Today, Yesterday, This Week, Older), Linear-inspired design
 */

import { isThisWeek, isToday, isYesterday } from "date-fns";
import { Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { createThread } from "../lib/hub-client";
import { cn } from "../lib/utils";
import { useThreads } from "../store";
import { ThreadItem } from "./ThreadItem";
import { Input } from "./ui/input";
import { ScrollArea } from "./ui/scroll-area";
import { Separator } from "./ui/separator";

interface ThreadSidebarProps {
	selectedThreadId?: string;
	onSelectThread?: (threadId: string) => void;
	className?: string;
}

type ThreadGroup = "Today" | "Yesterday" | "This Week" | "Older";

export function ThreadSidebar({
	selectedThreadId,
	onSelectThread,
	className,
}: ThreadSidebarProps) {
	const threads = useThreads();
	const [isCreating, setIsCreating] = useState(false);
	const [searchQuery, setSearchQuery] = useState("");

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

	const handleRename = (threadId: string) => {
		// TODO: Implement rename functionality
		console.log("Rename thread:", threadId);
	};

	const handleDelete = (threadId: string) => {
		// TODO: Implement delete functionality
		console.log("Delete thread:", threadId);
	};

	// Group threads by date
	const groupedThreads = useMemo(() => {
		// Filter threads by search query
		const filteredThreads = threads.filter((thread) => {
			if (!searchQuery.trim()) return true;
			const query = searchQuery.toLowerCase();
			return (
				thread.title?.toLowerCase().includes(query) ||
				thread.id.toLowerCase().includes(query)
			);
		});

		// Sort by most recent first
		const sortedThreads = [...filteredThreads].sort((a, b) => {
			const aTime = a.createdAt?.getTime?.() ?? 0;
			const bTime = b.createdAt?.getTime?.() ?? 0;
			const aValid = !isNaN(aTime) ? aTime : 0;
			const bValid = !isNaN(bTime) ? bTime : 0;
			return bValid - aValid;
		});

		// Group by date ranges
		const groups: Record<ThreadGroup, typeof sortedThreads> = {
			Today: [],
			Yesterday: [],
			"This Week": [],
			Older: [],
		};

		for (const thread of sortedThreads) {
			if (!thread.createdAt || isNaN(thread.createdAt.getTime())) {
				groups.Older.push(thread);
				continue;
			}

			if (isToday(thread.createdAt)) {
				groups.Today.push(thread);
			} else if (isYesterday(thread.createdAt)) {
				groups.Yesterday.push(thread);
			} else if (
				isThisWeek(thread.createdAt, {
					weekStartsOn: 1, // Monday
				})
			) {
				groups["This Week"].push(thread);
			} else {
				groups.Older.push(thread);
			}
		}

		return groups;
	}, [threads, searchQuery]);

	const hasThreads = threads.length > 0;
	const hasFilteredThreads = Object.values(groupedThreads).some(
		(group) => group.length > 0,
	);

	return (
		<div className={cn("flex flex-col h-full bg-background", className)}>
			{/* Header with New Thread button */}
			<div className="p-3 border-b border-border/40 space-y-3">
				<button
					type="button"
					onClick={handleNewThread}
					disabled={isCreating}
					className={cn(
						"w-full flex items-center justify-center gap-2",
						"px-3 py-2 rounded-md text-sm font-medium",
						"bg-violet-600 text-white hover:bg-violet-700",
						"focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2",
						"disabled:opacity-50 disabled:cursor-not-allowed",
						"transition-colors",
					)}
				>
					<Plus className="w-4 h-4" />
					<span>{isCreating ? "Creating..." : "New Thread"}</span>
				</button>

				{/* Search input */}
				<div className="relative">
					<Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
					<Input
						type="search"
						placeholder="Search threads..."
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						className={cn(
							"pl-8 h-8 text-sm bg-accent/20 border-accent/40",
							"focus-visible:ring-1 focus-visible:ring-violet-500",
						)}
					/>
				</div>
			</div>

			{/* Thread list with groups */}
			<ScrollArea className="flex-1">
				<div className="p-2">
					{!hasThreads ? (
						<div className="flex items-center justify-center py-12 px-4">
							<p className="text-sm text-muted-foreground text-center">
								No threads yet.
								<br />
								Click "New Thread" to start.
							</p>
						</div>
					) : !hasFilteredThreads ? (
						<div className="flex items-center justify-center py-12 px-4">
							<p className="text-sm text-muted-foreground text-center">
								No threads match your search.
							</p>
						</div>
					) : (
						<div className="space-y-4">
							{(
								["Today", "Yesterday", "This Week", "Older"] as ThreadGroup[]
							).map((groupName) => {
								const groupThreads = groupedThreads[groupName];
								if (groupThreads.length === 0) return null;

								return (
									<div key={groupName} className="space-y-1">
										<h3 className="px-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
											{groupName}
										</h3>
										<div className="space-y-0.5">
											{groupThreads.map((thread) => (
												<ThreadItem
													key={thread.id}
													thread={thread}
													isSelected={thread.id === selectedThreadId}
													onSelect={handleSelectThread}
													onRename={handleRename}
													onDelete={handleDelete}
												/>
											))}
										</div>
										{groupName !== "Older" &&
											groupedThreads.Older.length > 0 && (
												<Separator className="my-2" />
											)}
									</div>
								);
							})}
						</div>
					)}
				</div>
			</ScrollArea>
		</div>
	);
}
