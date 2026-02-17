/**
 * OrchestratorTaskModal - Task detail modal for orchestrator view
 *
 * Shows task details, associated threads, and provides quick actions:
 * - Open in Focus Mode
 * - Mark task as complete
 * - View and respond to blocked threads
 */

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { format, formatDistanceToNow } from "date-fns";
import {
	AlertCircle,
	Check,
	CheckCircle,
	Clock,
	ExternalLink,
	Loader2,
	MessageSquare,
	Pause,
	XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { stripHtml } from "@/components/ui/rich-text-content";
import { Separator } from "@/components/ui/separator";
import type { TaskWithExecution } from "@/hooks/use-orchestrator-data";
import { cn } from "@/lib/utils";
import { mutators, useZero } from "@/store/zero";
import type { MarkdownPlan, PlanData, Thread } from "@/types/thread";
import { PlanAnalysisCard } from "./PlanAnalysisCard";
import { PlanEditor } from "./PlanEditor";

interface OrchestratorTaskModalProps {
	task: TaskWithExecution | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onMarkComplete?: (taskId: string) => void;
}

const priorityLabels = {
	high: {
		label: "High",
		className: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
	},
	medium: {
		label: "Medium",
		className:
			"bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
	},
	low: {
		label: "Low",
		className:
			"bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
	},
};

const threadStatusIcons = {
	active: {
		icon: Loader2,
		className: "text-blue-600 animate-spin",
		label: "Running",
	},
	waiting: { icon: Pause, className: "text-orange-600", label: "Waiting" },
	resolved: {
		icon: CheckCircle,
		className: "text-green-600",
		label: "Resolved",
	},
	archived: {
		icon: CheckCircle,
		className: "text-muted-foreground",
		label: "Archived",
	},
	planning: { icon: Clock, className: "text-blue-600", label: "Planning" },
	failed: { icon: XCircle, className: "text-red-600", label: "Failed" },
};

export function OrchestratorTaskModal({
	task,
	open,
	onOpenChange,
	onMarkComplete,
}: OrchestratorTaskModalProps) {
	const zero = useZero();
	const [editingThreadId, setEditingThreadId] = useState<string | null>(null);

	if (!task) return null;

	const { threadCounts, threads } = task;
	const planningThreads = threads.filter((t) => t.status === "planning");
	const waitingThreads = threads.filter((t) => t.status === "waiting");
	const activeThreads = threads.filter((t) => t.status === "active");
	const otherThreads = threads.filter(
		(t) =>
			t.status !== "waiting" &&
			t.status !== "active" &&
			t.status !== "planning",
	);

	const handleMarkComplete = () => {
		if (onMarkComplete) {
			onMarkComplete(task.id);
			onOpenChange(false);
		}
	};

	const handleApprovePlan = async (threadId: string) => {
		try {
			await zero.mutate(
				mutators.threads.approvePlan({
					id: threadId,
					timestamp: Date.now(),
				}),
			);
		} catch (error) {
			console.error("Failed to approve plan:", error);
		}
	};

	const handleRejectPlan = async (threadId: string) => {
		try {
			await zero.mutate(
				mutators.threads.rejectPlan({
					id: threadId,
					timestamp: Date.now(),
				}),
			);
		} catch (error) {
			console.error("Failed to reject plan:", error);
		}
	};

	const handleEditPlan = (threadId: string) => {
		setEditingThreadId(threadId);
	};

	const handleSavePlan = async (threadId: string, plan: MarkdownPlan) => {
		try {
			await fetch(`/api/threads/${threadId}/plan`, {
				method: "PUT",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ plan }),
			});
		} catch (error) {
			console.error("Failed to save plan:", error);
		}
		setEditingThreadId(null);
	};

	const editingThread = editingThreadId
		? threads.find((t) => t.id === editingThreadId)
		: null;

	return (
		<>
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
				<DialogHeader>
					<div className="flex items-start gap-3">
						<div className="flex-1">
							<DialogTitle className="text-xl">{task.title}</DialogTitle>
							<DialogDescription className="mt-1">
								{task.description
									? stripHtml(task.description)
									: "No description"}
							</DialogDescription>
						</div>
						<Badge
							className={cn(
								"shrink-0",
								priorityLabels[task.priority].className,
							)}
						>
							{priorityLabels[task.priority].label}
						</Badge>
					</div>
				</DialogHeader>

				{/* Task metadata */}
				<div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
					{task.dueDate && (
						<div className="flex items-center gap-1">
							<Clock className="h-4 w-4" />
							Due {format(task.dueDate, "MMM d, yyyy")}
						</div>
					)}
					{task.tags.length > 0 && (
						<div className="flex items-center gap-2">
							{task.tags.map((tag) => (
								<Badge key={tag} variant="outline" className="text-xs">
									{tag}
								</Badge>
							))}
						</div>
					)}
				</div>

				{/* Execution status summary */}
				<div className="flex items-center gap-4 p-3 bg-muted/50 rounded-lg">
					<div className="flex items-center gap-2">
						{task.executionState === "blocked" && (
							<>
								<AlertCircle className="h-5 w-5 text-orange-600" />
								<span className="font-medium text-orange-600">Needs Input</span>
							</>
						)}
						{task.executionState === "active" && (
							<>
								<Loader2 className="h-5 w-5 text-blue-600 animate-spin" />
								<span className="font-medium text-blue-600">In Progress</span>
							</>
						)}
						{task.executionState === "idle" && (
							<>
								<Clock className="h-5 w-5 text-muted-foreground" />
								<span className="font-medium">Not Started</span>
							</>
						)}
					</div>
					<div className="flex-1" />
					{threadCounts.total > 0 && (
						<div className="flex items-center gap-3 text-sm">
							{threadCounts.active > 0 && (
								<span className="text-blue-600">
									{threadCounts.active} running
								</span>
							)}
							{threadCounts.waiting > 0 && (
								<span className="text-orange-600">
									{threadCounts.waiting} waiting
								</span>
							)}
							{threadCounts.completed > 0 && (
								<span className="text-green-600">
									{threadCounts.completed} done
								</span>
							)}
						</div>
					)}
				</div>

				{/* Planning threads - awaiting plan approval */}
				{planningThreads.length > 0 && (
					<div className="space-y-3">
						<h3 className="text-sm font-semibold text-blue-600 flex items-center gap-2">
							<Clock className="h-4 w-4" />
							Plan Ready for Review ({planningThreads.length})
						</h3>
						<div className="space-y-3">
							{planningThreads.map((thread) =>
								thread.plan ? (
									<PlanAnalysisCard
										key={thread.id}
										threadId={thread.id}
										plan={thread.plan}
										onApprove={() => handleApprovePlan(thread.id)}
										onReject={() => handleRejectPlan(thread.id)}
										onEditPlan={() => handleEditPlan(thread.id)}
									/>
								) : null,
							)}
						</div>
					</div>
				)}

				{/* Waiting threads - prominent display for human-in-the-loop */}
				{waitingThreads.length > 0 && (
					<div className="space-y-3">
						<h3 className="text-sm font-semibold text-orange-600 flex items-center gap-2">
							<AlertCircle className="h-4 w-4" />
							Needs Your Input ({waitingThreads.length})
						</h3>
						<div className="space-y-2">
							{waitingThreads.map((thread) => (
								<ThreadCard
									key={thread.id}
									thread={thread}
									taskId={task.id}
									variant="warning"
								/>
							))}
						</div>
					</div>
				)}

				{/* Active threads */}
				{activeThreads.length > 0 && (
					<div className="space-y-3">
						<h3 className="text-sm font-semibold text-blue-600 flex items-center gap-2">
							<Loader2 className="h-4 w-4 animate-spin" />
							Currently Running ({activeThreads.length})
						</h3>
						<div className="space-y-2">
							{activeThreads.map((thread) => (
								<ThreadCard
									key={thread.id}
									thread={thread}
									taskId={task.id}
									variant="active"
								/>
							))}
						</div>
					</div>
				)}

				{/* Other threads */}
				{otherThreads.length > 0 && (
					<div className="space-y-3">
						<h3 className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
							<MessageSquare className="h-4 w-4" />
							Other Threads ({otherThreads.length})
						</h3>
						<div className="space-y-2">
							{otherThreads.map((thread) => (
								<ThreadCard
									key={thread.id}
									thread={thread}
									taskId={task.id}
									variant="default"
								/>
							))}
						</div>
					</div>
				)}

				{threads.length === 0 && (
					<div className="text-center py-8 text-muted-foreground">
						<MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-50" />
						<p>No threads yet</p>
						<p className="text-sm">
							Start working on this task to create threads
						</p>
					</div>
				)}

				<Separator />

				<DialogFooter className="gap-2 sm:gap-2">
					{!task.completed && onMarkComplete && (
						<Button
							variant="outline"
							onClick={handleMarkComplete}
							className="mr-auto"
						>
							<Check className="h-4 w-4 mr-1" />
							Mark Complete
						</Button>
					)}
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Close
					</Button>
					<Link to="/tasks/$taskId" params={{ taskId: task.id }}>
						<Button>
							<ExternalLink className="h-4 w-4 mr-1" />
							View Task Details
						</Button>
					</Link>
				</DialogFooter>
			</DialogContent>
		</Dialog>

			{/* Plan Editor Modal */}
			{editingThread?.plan && (
				<PlanEditor
					plan={editingThread.plan as PlanData}
					open={!!editingThreadId}
					onOpenChange={(isOpen) => {
						if (!isOpen) setEditingThreadId(null);
					}}
					onSave={(plan) => handleSavePlan(editingThread.id, plan)}
					onCancel={() => setEditingThreadId(null)}
				/>
			)}
		</>
	);
}

interface ThreadCardProps {
	thread: Thread;
	taskId: string;
	variant: "warning" | "active" | "default";
}

function ThreadCard({ thread, taskId, variant }: ThreadCardProps) {
	const statusConfig = threadStatusIcons[thread.status];
	const StatusIcon = statusConfig?.icon || MessageSquare;

	return (
		<div
			className={cn(
				"p-3 rounded-lg border",
				variant === "warning" &&
					"bg-orange-50/50 dark:bg-orange-950/20 border-orange-200 dark:border-orange-800",
				variant === "active" &&
					"bg-blue-50/50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800",
				variant === "default" && "bg-muted/30 border-border",
			)}
		>
			<div className="flex items-start gap-3">
				<StatusIcon
					className={cn(
						"h-4 w-4 mt-0.5 shrink-0",
						statusConfig?.className || "text-muted-foreground",
					)}
				/>
				<div className="flex-1 min-w-0">
					<div className="flex items-center gap-2">
						<span className="font-medium text-sm truncate">{thread.title}</span>
						<span className="text-xs text-muted-foreground">
							{formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
						</span>
					</div>

					{/* Waiting reason - prominently displayed */}
					{thread.waitingReason && (
						<div className="mt-2 p-2 bg-background rounded text-sm">
							<p className="text-orange-700 dark:text-orange-300">
								"{thread.waitingReason}"
							</p>
							{thread.waitingSince && (
								<p className="text-xs text-muted-foreground mt-1">
									Waiting {formatDistanceToNow(thread.waitingSince)}
								</p>
							)}
						</div>
					)}
				</div>

				<Link
					to="/tasks/$taskId"
					params={{ taskId }}
					search={{ threadId: thread.id }}
					className="shrink-0"
				>
					<Button variant="ghost" size="sm">
						View
					</Button>
				</Link>
			</div>
		</div>
	);
}
