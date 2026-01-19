/**
 * TaskDetailView - Main content area for task details (Linear-inspired)
 *
 * Shows:
 * - Editable task title
 * - Rich text notes editor
 * - Threads section (AI conversations)
 * - Plan review UI for planning threads
 */

import { formatDistanceToNow } from "date-fns";
import {
	CheckCircle,
	CircleDashed,
	Loader2,
	MessageSquare,
	Pause,
	Plus,
	XCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";
import type { Thread } from "@/types/thread";
import { NotesEditor } from "./NotesEditor";
import { PlanReviewCard } from "./PlanReviewCard";

interface TaskDetailViewProps {
	task: Task;
	threads: Thread[];
	planningThreads: Thread[];
	activeThreads: Thread[];
	waitingThreads: Thread[];
	completedThreads: Thread[];
	selectedThreadId: string | null;
	onSelectThread: (id: string | null) => void;
	onNewThread: () => void;
	onUpdateTask: (updates: Partial<Task>) => void;
	onApprovePlan: (threadId: string) => Promise<void>;
	onRejectPlan: (threadId: string) => Promise<void>;
}

export function TaskDetailView({
	task,
	threads,
	planningThreads,
	activeThreads,
	waitingThreads,
	completedThreads,
	selectedThreadId,
	onSelectThread,
	onNewThread,
	onUpdateTask,
	onApprovePlan,
	onRejectPlan,
}: TaskDetailViewProps) {
	const [isEditingTitle, setIsEditingTitle] = useState(false);
	const [titleValue, setTitleValue] = useState(task.title);
	const titleInputRef = useRef<HTMLInputElement>(null);
	const [threadsOpen, setThreadsOpen] = useState(true);

	// Update local state when task changes
	useEffect(() => {
		setTitleValue(task.title);
	}, [task.title]);

	// Focus title input when editing
	useEffect(() => {
		if (isEditingTitle && titleInputRef.current) {
			titleInputRef.current.focus();
			titleInputRef.current.select();
		}
	}, [isEditingTitle]);

	const handleTitleSave = useCallback(() => {
		const trimmed = titleValue.trim();
		if (trimmed && trimmed !== task.title) {
			onUpdateTask({ title: trimmed });
		} else {
			setTitleValue(task.title);
		}
		setIsEditingTitle(false);
	}, [titleValue, task.title, onUpdateTask]);

	const handleTitleKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			if (e.key === "Enter") {
				e.preventDefault();
				handleTitleSave();
			} else if (e.key === "Escape") {
				setTitleValue(task.title);
				setIsEditingTitle(false);
			}
		},
		[handleTitleSave, task.title],
	);

	const handleDescriptionChange = useCallback(
		(content: string) => {
			// Only update if content actually changed (ignore spurious updates)
			if (content !== task.description) {
				onUpdateTask({ description: content });
			}
		},
		[task.description, onUpdateTask],
	);

	const hasWaitingThreads = waitingThreads.length > 0;
	const hasPlanningThreads = planningThreads.length > 0;

	return (
		<div className="flex-1 overflow-y-auto">
			<div className="max-w-3xl mx-auto px-8 py-6">
				{/* Plan Review Section - Show prominently when there are planning threads */}
				{hasPlanningThreads && (
					<div className="mb-6 space-y-4">
						{planningThreads.map((thread) => (
							<PlanReviewCard
								key={thread.id}
								thread={thread}
								onApprove={() => onApprovePlan(thread.id)}
								onReject={() => onRejectPlan(thread.id)}
								onViewThread={() => onSelectThread(thread.id)}
							/>
						))}
					</div>
				)}

				{/* Task Title - Editable */}
				<div className="mb-6">
					{isEditingTitle ? (
						<input
							ref={titleInputRef}
							type="text"
							value={titleValue}
							onChange={(e) => setTitleValue(e.target.value)}
							onBlur={handleTitleSave}
							onKeyDown={handleTitleKeyDown}
							className={cn(
								"w-full text-2xl font-semibold bg-transparent",
								"border-none outline-none focus:ring-0",
								"placeholder:text-muted-foreground",
							)}
							placeholder="Task title..."
						/>
					) : (
						<h1
							className={cn(
								"text-2xl font-semibold cursor-text",
								"hover:bg-muted/50 -mx-2 px-2 py-1 rounded transition-colors",
							)}
							onClick={() => setIsEditingTitle(true)}
						>
							{task.title}
						</h1>
					)}
				</div>

				{/* Notes/Description Editor */}
				<div className="mb-8">
					<NotesEditor
						content={task.description || ""}
						onChange={handleDescriptionChange}
						placeholder="Add a description..."
						className="min-h-[150px]"
					/>
				</div>

				{/* Threads Section */}
				<Collapsible open={threadsOpen} onOpenChange={setThreadsOpen}>
					<div className="border-t pt-6">
						<div className="flex items-center justify-between mb-4">
							<CollapsibleTrigger asChild>
								<button
									type="button"
									className={cn(
										"flex items-center gap-2 text-sm font-medium",
										"hover:text-foreground text-muted-foreground transition-colors",
									)}
								>
									<MessageSquare className="h-4 w-4" />
									<span>Threads</span>
									{threads.length > 0 && (
										<span className="text-xs bg-muted px-1.5 py-0.5 rounded">
											{threads.length}
										</span>
									)}
									{hasWaitingThreads && (
										<span className="text-xs bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 px-1.5 py-0.5 rounded">
											{waitingThreads.length} waiting
										</span>
									)}
									{hasPlanningThreads && (
										<span className="text-xs bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 px-1.5 py-0.5 rounded">
											{planningThreads.length} planning
										</span>
									)}
								</button>
							</CollapsibleTrigger>
							<Button
								variant="ghost"
								size="sm"
								onClick={onNewThread}
								className="h-7 text-xs"
							>
								<Plus className="h-3 w-3 mr-1" />
								Add thread
							</Button>
						</div>

						<CollapsibleContent>
							{threads.length === 0 ? (
								<div className="py-8 text-center">
									<p className="text-sm text-muted-foreground mb-2">
										No threads yet
									</p>
									<p className="text-xs text-muted-foreground">
										Create a thread to start working with AI on this task
									</p>
								</div>
							) : (
								<div className="space-y-2">
									{/* Waiting threads first */}
									{waitingThreads.map((thread) => (
										<ThreadRow
											key={thread.id}
											thread={thread}
											isSelected={thread.id === selectedThreadId}
											onClick={() =>
												onSelectThread(
													thread.id === selectedThreadId ? null : thread.id,
												)
											}
										/>
									))}

									{/* Planning threads */}
									{planningThreads.map((thread) => (
										<ThreadRow
											key={thread.id}
											thread={thread}
											isSelected={thread.id === selectedThreadId}
											onClick={() =>
												onSelectThread(
													thread.id === selectedThreadId ? null : thread.id,
												)
											}
										/>
									))}

									{/* Active threads */}
									{activeThreads.map((thread) => (
										<ThreadRow
											key={thread.id}
											thread={thread}
											isSelected={thread.id === selectedThreadId}
											onClick={() =>
												onSelectThread(
													thread.id === selectedThreadId ? null : thread.id,
												)
											}
										/>
									))}

									{/* Completed threads */}
									{completedThreads.map((thread) => (
										<ThreadRow
											key={thread.id}
											thread={thread}
											isSelected={thread.id === selectedThreadId}
											onClick={() =>
												onSelectThread(
													thread.id === selectedThreadId ? null : thread.id,
												)
											}
										/>
									))}
								</div>
							)}
						</CollapsibleContent>
					</div>
				</Collapsible>
			</div>
		</div>
	);
}

// Thread row component (Linear-style)
interface ThreadRowProps {
	thread: Thread;
	isSelected: boolean;
	onClick: () => void;
}

const statusConfig = {
	active: {
		icon: Loader2,
		iconClass: "text-blue-500 animate-spin",
		label: "Active",
	},
	waiting: {
		icon: Pause,
		iconClass: "text-orange-500",
		label: "Waiting",
	},
	resolved: {
		icon: CheckCircle,
		iconClass: "text-green-500",
		label: "Done",
	},
	archived: {
		icon: CheckCircle,
		iconClass: "text-muted-foreground",
		label: "Archived",
	},
	planning: {
		icon: CircleDashed,
		iconClass: "text-purple-600",
		label: "Plan Ready",
	},
	failed: {
		icon: XCircle,
		iconClass: "text-red-500",
		label: "Failed",
	},
};

function ThreadRow({ thread, isSelected, onClick }: ThreadRowProps) {
	const config = statusConfig[thread.status] || statusConfig.active;
	const Icon = config.icon;

	return (
		<button
			type="button"
			onClick={onClick}
			className={cn(
				"group w-full flex items-center gap-3 px-3 py-1.5 rounded-md text-left text-sm",
				"transition-colors hover:bg-muted/60",
				isSelected
					? "bg-muted font-medium text-foreground"
					: "text-muted-foreground",
			)}
		>
			<div className="flex items-center justify-center w-4 h-4">
				<Icon className={cn("h-3.5 w-3.5", config.iconClass)} />
			</div>

			<div className="flex-1 min-w-0 flex items-center justify-between gap-4">
				<div className="flex items-center gap-2 min-w-0">
					<span
						className={cn(
							"truncate",
							isSelected ? "text-foreground" : "group-hover:text-foreground",
						)}
					>
						{thread.title}
					</span>
					{thread.status === "waiting" && (
						<div className="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-orange-500" />
					)}
					{thread.status === "planning" && (
						<div className="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-purple-500" />
					)}
				</div>

				<span className="flex-shrink-0 text-[10px] opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
					{formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
				</span>
			</div>
		</button>
	);
}
