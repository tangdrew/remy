/**
 * ActivityFeed - Shows all threads with recent activity
 *
 * Features:
 * - Filter tabs: "All" / "Needs Me"
 * - Time-based grouping: "Now" (last 15min), "Earlier", "Yesterday"
 * - Status icons, title, message preview, relative time, actions
 * - Uses Zero queries for threads
 */

import { useNavigate } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import {
	AlertCircle,
	CheckCircle2,
	ChevronRight,
	Circle,
	Clock,
	Loader2,
	MessageSquare,
	XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { queries, useQuery } from "@/store/zero";
import type { Thread, ThreadStatus } from "@/types/thread";

type FilterTab = "all" | "needs-me";

interface ActivityItem {
	thread: Thread;
	taskTitle?: string;
	relativeTime: string;
	timeGroup: "now" | "earlier" | "yesterday" | "older";
}

const statusIcons: Record<
	ThreadStatus,
	{ icon: React.ComponentType<{ className?: string }>; className: string }
> = {
	planning: { icon: Clock, className: "text-purple-500" },
	active: { icon: Loader2, className: "text-yellow-500 animate-spin" },
	waiting: { icon: AlertCircle, className: "text-blue-500" },
	resolved: { icon: CheckCircle2, className: "text-green-500" },
	failed: { icon: XCircle, className: "text-red-500" },
	archived: { icon: Circle, className: "text-muted-foreground" },
};

export function ActivityFeed() {
	const navigate = useNavigate();
	const [filterTab, setFilterTab] = useState<FilterTab>("all");

	// Fetch all threads with recent activity
	const [threadRows] = useQuery(queries.threads.all());

	// Fetch all tasks to get task titles
	const [taskRows] = useQuery(queries.tasks.all());

	// Build activity items with grouping
	const activityItems = useMemo(() => {
		const now = Date.now();
		const fifteenMinutesAgo = now - 15 * 60 * 1000;
		const todayStart = new Date().setHours(0, 0, 0, 0);
		const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;

		// Create task map for lookups
		const taskMap = new Map(taskRows.map((t) => [t.id, t.title]));

		// Convert threads to activity items
		const items: ActivityItem[] = threadRows.map((row) => {
			const updatedAt = row.updated_at ?? row.created_at ?? 0;
			const thread: Thread = {
				id: row.id,
				title: row.title || "Untitled Thread",
				preview: "",
				status: (row.status ?? "active") as ThreadStatus,
				messageCount: 0,
				createdAt: new Date(row.created_at ?? 0),
				updatedAt: new Date(updatedAt),
				taskId: row.task_id ?? undefined,
				waitingReason: row.waiting_reason ?? undefined,
				waitingSince: row.waiting_since
					? new Date(row.waiting_since)
					: undefined,
				waitingType: row.waiting_type as Thread["waitingType"],
			};

			// Determine time group
			let timeGroup: ActivityItem["timeGroup"];
			if (updatedAt >= fifteenMinutesAgo) {
				timeGroup = "now";
			} else if (updatedAt >= todayStart) {
				timeGroup = "earlier";
			} else if (updatedAt >= yesterdayStart) {
				timeGroup = "yesterday";
			} else {
				timeGroup = "older";
			}

			return {
				thread,
				taskTitle: thread.taskId ? taskMap.get(thread.taskId) : undefined,
				relativeTime: formatDistanceToNow(new Date(updatedAt), {
					addSuffix: true,
				}),
				timeGroup,
			};
		});

		// Filter based on tab
		let filteredItems = items;
		if (filterTab === "needs-me") {
			// Show threads that need attention: planning or waiting
			filteredItems = items.filter(
				(item) =>
					item.thread.status === "planning" || item.thread.status === "waiting",
			);
		}

		return filteredItems;
	}, [threadRows, taskRows, filterTab]);

	// Group by time
	const groupedItems = useMemo(() => {
		const groups = {
			now: [] as ActivityItem[],
			earlier: [] as ActivityItem[],
			yesterday: [] as ActivityItem[],
			older: [] as ActivityItem[],
		};

		for (const item of activityItems) {
			groups[item.timeGroup].push(item);
		}

		return groups;
	}, [activityItems]);

	const handleThreadClick = (thread: Thread) => {
		if (thread.taskId) {
			// Navigate to task details for this task
			navigate({ to: "/tasks/$taskId", params: { taskId: thread.taskId } });
		}
	};

	return (
		<div className="h-full flex flex-col bg-background">
			{/* Filter tabs */}
			<div className="border-b border-border/50 px-4 py-3">
				<div className="flex items-center gap-1">
					<button
						type="button"
						onClick={() => setFilterTab("all")}
						className={cn(
							"px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
							filterTab === "all"
								? "bg-accent text-accent-foreground"
								: "text-muted-foreground hover:text-foreground hover:bg-accent/50",
						)}
					>
						All
					</button>
					<button
						type="button"
						onClick={() => setFilterTab("needs-me")}
						className={cn(
							"px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
							filterTab === "needs-me"
								? "bg-accent text-accent-foreground"
								: "text-muted-foreground hover:text-foreground hover:bg-accent/50",
						)}
					>
						Needs Me
					</button>
				</div>
			</div>

			{/* Activity list */}
			<div className="flex-1 overflow-y-auto">
				{activityItems.length === 0 ? (
					<div className="flex flex-col items-center justify-center h-full text-center px-4 py-12">
						<MessageSquare className="h-12 w-12 text-muted-foreground/50 mb-4" />
						<p className="text-sm text-muted-foreground">
							{filterTab === "needs-me"
								? "No threads need your attention right now"
								: "No activity to show"}
						</p>
					</div>
				) : (
					<div className="space-y-6 p-4">
						{/* Now group */}
						{groupedItems.now.length > 0 && (
							<TimeGroup
								title="Now"
								items={groupedItems.now}
								onThreadClick={handleThreadClick}
							/>
						)}

						{/* Earlier group */}
						{groupedItems.earlier.length > 0 && (
							<TimeGroup
								title="Earlier"
								items={groupedItems.earlier}
								onThreadClick={handleThreadClick}
							/>
						)}

						{/* Yesterday group */}
						{groupedItems.yesterday.length > 0 && (
							<TimeGroup
								title="Yesterday"
								items={groupedItems.yesterday}
								onThreadClick={handleThreadClick}
							/>
						)}

						{/* Older group */}
						{groupedItems.older.length > 0 && (
							<TimeGroup
								title="Older"
								items={groupedItems.older}
								onThreadClick={handleThreadClick}
							/>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

interface TimeGroupProps {
	title: string;
	items: ActivityItem[];
	onThreadClick: (thread: Thread) => void;
}

function TimeGroup({ title, items, onThreadClick }: TimeGroupProps) {
	return (
		<div>
			<h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
				{title}
			</h2>
			<div className="space-y-2">
				{items.map((item) => (
					<ActivityItemCard
						key={item.thread.id}
						item={item}
						onClick={() => onThreadClick(item.thread)}
					/>
				))}
			</div>
		</div>
	);
}

interface ActivityItemCardProps {
	item: ActivityItem;
	onClick: () => void;
}

function ActivityItemCard({ item, onClick }: ActivityItemCardProps) {
	const { thread, taskTitle, relativeTime } = item;
	const statusConfig = statusIcons[thread.status];
	const StatusIcon = statusConfig.icon;

	return (
		<button
			type="button"
			onClick={onClick}
			className="w-full group bg-card border border-border rounded-lg p-3 text-left transition-all hover:border-border/80 hover:bg-accent/50"
		>
			<div className="flex items-start gap-3">
				{/* Status icon */}
				<div className="mt-0.5 shrink-0">
					<StatusIcon className={cn("h-4 w-4", statusConfig.className)} />
				</div>

				{/* Content */}
				<div className="flex-1 min-w-0">
					{/* Thread title */}
					<h3 className="text-sm font-medium text-foreground leading-snug mb-1 line-clamp-1">
						{thread.title}
					</h3>

					{/* Task title if available */}
					{taskTitle && (
						<p className="text-xs text-muted-foreground mb-1">
							Task: {taskTitle}
						</p>
					)}

					{/* Waiting reason for threads that need attention */}
					{thread.status === "waiting" && thread.waitingReason && (
						<p className="text-xs text-muted-foreground italic line-clamp-2 mb-1">
							"{thread.waitingReason}"
						</p>
					)}

					{/* Relative time */}
					<p className="text-xs text-muted-foreground/80">{relativeTime}</p>
				</div>

				{/* Arrow icon */}
				<div className="mt-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
					<ChevronRight className="h-4 w-4 text-muted-foreground" />
				</div>
			</div>
		</button>
	);
}
