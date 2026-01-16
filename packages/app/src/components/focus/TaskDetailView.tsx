/**
 * TaskDetailView - Main content area for task details (Linear-inspired)
 *
 * Shows:
 * - Editable task title
 * - Rich text notes editor
 * - Threads section (AI conversations)
 */

import { useState, useCallback, useRef, useEffect } from "react";
import { Plus, MessageSquare, Loader2, Pause, CheckCircle, Clock, XCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { Button } from "@/components/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { NotesEditor } from "./NotesEditor";
import type { Task } from "@/types/task";
import type { Thread } from "@/types/thread";

interface TaskDetailViewProps {
	task: Task;
	threads: Thread[];
	activeThreads: Thread[];
	waitingThreads: Thread[];
	completedThreads: Thread[];
	selectedThreadId: string | null;
	onSelectThread: (id: string | null) => void;
	onNewThread: () => void;
	onUpdateTask: (updates: Partial<Task>) => void;
}

export function TaskDetailView({
	task,
	threads,
	activeThreads,
	waitingThreads,
	completedThreads,
	selectedThreadId,
	onSelectThread,
	onNewThread,
	onUpdateTask,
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

	return (
		<div className="flex-1 overflow-y-auto">
			<div className="max-w-3xl mx-auto px-8 py-6">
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
		icon: Clock,
		iconClass: "text-blue-600",
		label: "Planning",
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
				"w-full flex items-center gap-3 px-3 py-2 rounded-md text-left",
				"transition-colors hover:bg-muted/50",
				isSelected && "bg-muted ring-1 ring-primary/20",
				thread.status === "waiting" && "bg-orange-50/50 dark:bg-orange-950/20",
			)}
		>
			<Icon className={cn("h-4 w-4 flex-shrink-0", config.iconClass)} />
			<div className="flex-1 min-w-0">
				<div className="flex items-center gap-2">
					<span className="text-sm font-medium truncate">{thread.title}</span>
					{thread.status === "waiting" && (
						<span className="text-xs bg-orange-100 dark:bg-orange-900/30 text-orange-600 dark:text-orange-400 px-1.5 py-0.5 rounded">
							Needs input
						</span>
					)}
				</div>
				{thread.status === "waiting" && thread.waitingReason && (
					<p className="text-xs text-orange-600/80 dark:text-orange-400/80 truncate mt-0.5">
						{thread.waitingReason}
					</p>
				)}
			</div>
			<span className="text-xs text-muted-foreground flex-shrink-0">
				{formatDistanceToNow(thread.updatedAt, { addSuffix: true })}
			</span>
		</button>
	);
}
