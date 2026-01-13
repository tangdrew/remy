/**
 * ThreadList component
 * Displays a list or grid of threads with filtering and sorting
 * Supports Active/Archived filtering and Recent/Alphabetical sorting
 */

import type { Thread } from "@remy/core";
import { MessageSquarePlus } from "lucide-react";
import { useMemo } from "react";
import { useThreads } from "../../lib/chat/use-threads";
import type { ThreadFilter, ThreadSort } from "../../lib/chat/use-threads";
import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../ui/select";
import { Tabs, TabsList, TabsTrigger } from "../ui/tabs";
import { ThreadCard } from "./thread-card";

export interface ThreadListProps {
	selectedThreadId?: string;
	onSelectThread?: (threadId: string) => void;
	onNewThread?: () => void;
	onRenameThread?: (threadId: string, newTitle: string) => void;
	onDeleteThread?: (threadId: string) => void;
	onArchiveThread?: (threadId: string) => void;
	className?: string;
}

/**
 * ThreadList - Display a filterable, sortable list of threads
 *
 * Simple interface: Just provide thread selection and CRUD callbacks.
 * Deep implementation: Handles filtering, sorting, empty states, loading states.
 */
export function ThreadList({
	selectedThreadId,
	onSelectThread,
	onNewThread,
	onRenameThread,
	onDeleteThread,
	onArchiveThread,
	className,
}: ThreadListProps) {
	const {
		threads,
		filter,
		setFilter,
		sort,
		setSort,
		isLoading,
		messageCountByThread,
		previewByThread,
	} = useThreads();

	// Memoize grouped threads for rendering
	const groupedThreads = useMemo(() => {
		const groups: Record<string, Thread[]> = {
			Today: [],
			Yesterday: [],
			"This Week": [],
			Older: [],
		};

		for (const thread of threads) {
			const age = Date.now() - thread.updatedAt.getTime();
			const oneDay = 24 * 60 * 60 * 1000;

			if (age < oneDay) {
				groups.Today.push(thread);
			} else if (age < 2 * oneDay) {
				groups.Yesterday.push(thread);
			} else if (age < 7 * oneDay) {
				groups["This Week"].push(thread);
			} else {
				groups.Older.push(thread);
			}
		}

		return groups;
	}, [threads]);

	const hasThreads = threads.length > 0;

	return (
		<div className={cn("flex flex-col h-full", className)}>
			{/* Header with filters and actions */}
			<div className="flex flex-col gap-3 p-4 border-b border-border/40">
				<div className="flex items-center justify-between">
					<h2 className="text-lg font-semibold">Threads</h2>
					{onNewThread && (
						<Button
							onClick={onNewThread}
							size="sm"
							className="gap-2"
						>
							<MessageSquarePlus className="w-4 h-4" />
							New Thread
						</Button>
					)}
				</div>

				{/* Filter and Sort controls */}
				<div className="flex items-center gap-2">
					{/* Filter tabs */}
					<Tabs value={filter} onValueChange={(v) => setFilter(v as ThreadFilter)}>
						<TabsList>
							<TabsTrigger value="active">Active</TabsTrigger>
							<TabsTrigger value="archived">Archived</TabsTrigger>
						</TabsList>
					</Tabs>

					{/* Sort selector */}
					<Select value={sort} onValueChange={(v) => setSort(v as ThreadSort)}>
						<SelectTrigger className="w-[140px]">
							<SelectValue placeholder="Sort by..." />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="recent">Recent</SelectItem>
							<SelectItem value="alphabetical">Alphabetical</SelectItem>
						</SelectContent>
					</Select>
				</div>
			</div>

			{/* Thread list content */}
			<div className="flex-1 overflow-y-auto p-4">
				{isLoading ? (
					<div className="flex items-center justify-center h-32">
						<p className="text-sm text-muted-foreground">Loading threads...</p>
					</div>
				) : !hasThreads ? (
					<div className="flex flex-col items-center justify-center h-32 space-y-3 text-center">
						<div className="p-3 rounded-full bg-accent/20">
							<MessageSquarePlus className="w-6 h-6 text-muted-foreground" />
						</div>
						<div className="space-y-1">
							<p className="text-sm font-medium text-foreground">No threads</p>
							<p className="text-xs text-muted-foreground">
								Start a conversation to get help.
							</p>
						</div>
						{onNewThread && (
							<Button onClick={onNewThread} variant="outline" size="sm">
								Create New Thread
							</Button>
						)}
					</div>
				) : sort === "alphabetical" ? (
					// Flat alphabetical list
					<div className="space-y-2">
						{threads.map((thread) => (
							<ThreadCard
								key={thread.id}
								thread={thread}
								preview={previewByThread[thread.id]}
								messageCount={messageCountByThread[thread.id] || 0}
								isSelected={thread.id === selectedThreadId}
								onClick={() => onSelectThread?.(thread.id)}
								onRename={onRenameThread}
								onDelete={onDeleteThread}
								onArchive={onArchiveThread}
							/>
						))}
					</div>
				) : (
					// Grouped by time
					<div className="space-y-6">
						{Object.entries(groupedThreads).map(([groupName, groupThreads]) => {
							if (groupThreads.length === 0) return null;

							return (
								<div key={groupName} className="space-y-2">
									<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-1">
										{groupName}
									</h3>
									<div className="space-y-2">
										{groupThreads.map((thread) => (
											<ThreadCard
												key={thread.id}
												thread={thread}
												preview={previewByThread[thread.id]}
												messageCount={messageCountByThread[thread.id] || 0}
												isSelected={thread.id === selectedThreadId}
												onClick={() => onSelectThread?.(thread.id)}
												onRename={onRenameThread}
												onDelete={onDeleteThread}
												onArchive={onArchiveThread}
											/>
										))}
									</div>
								</div>
							);
						})}
					</div>
				)}
			</div>
		</div>
	);
}
