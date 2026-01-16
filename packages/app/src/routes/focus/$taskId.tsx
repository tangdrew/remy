/**
 * /focus/$taskId - Focus Mode for deep work on a single task (Linear-inspired)
 *
 * Layout:
 * - Main area: Task details with editable title, notes editor, threads
 * - Right sidebar: Properties panel (status, priority, due date, tags)
 * - Bottom: Selected thread expanded with conversation view
 *
 * Features:
 * - Inline task editing (title, description)
 * - Rich text notes using Tiptap
 * - Multiple AI threads per task
 * - Thread status indicators (active/waiting/completed)
 */

import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, useCallback } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { queries, useQuery, useZero, mutators } from "@/store/zero";
import { useThreadsByTask } from "@/hooks/use-threads-by-task";
import {
	FocusLayout,
	TaskDetailView,
	TaskPropertiesPanel,
	ThreadPanel,
	NewThreadModal,
} from "@/components/focus";
import type { Task } from "@/types/task";

export const Route = createFileRoute("/focus/$taskId")({
	component: FocusMode,
	ssr: false,
	loader: async ({ context, params }) => {
		const { taskId } = params;
		// Preload task and its threads
		context.zero?.run(queries.tasks.byId({ id: taskId }));
		context.zero?.run(queries.threads.byTaskId({ taskId }));
	},
});

function FocusMode() {
	const { taskId } = Route.useParams();
	const zero = useZero();

	// Task data
	const [taskRows] = useQuery(queries.tasks.byId({ id: taskId }));
	const taskRow = taskRows[0];

	// Thread data
	const {
		threads,
		activeThreads,
		waitingThreads,
		completedThreads,
		createThread,
		resumeThread,
	} = useThreadsByTask(taskId);

	// UI state
	const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
	const [showNewThreadModal, setShowNewThreadModal] = useState(false);

	// Convert task row to Task type
	const task: Task | null = useMemo(() => {
		if (!taskRow) return null;
		return {
			id: taskRow.id,
			title: taskRow.title,
			description: taskRow.description ?? undefined,
			dueDate: taskRow.due_at ? new Date(taskRow.due_at) : undefined,
			scheduledAt: taskRow.scheduled_at
				? new Date(taskRow.scheduled_at)
				: undefined,
			priority:
				taskRow.priority === 3
					? "high"
					: taskRow.priority === 2
						? "medium"
						: "low",
			status: (taskRow.status ?? "today") as Task["status"],
			tags: Array.isArray(taskRow.tags) ? (taskRow.tags as string[]) : [],
			agentActionable: taskRow.agent_actionable === 1,
			completed: taskRow.status === "done",
			completedAt: taskRow.completed_at
				? new Date(taskRow.completed_at)
				: undefined,
			createdAt: new Date(taskRow.created_at ?? 0),
			sortOrder: taskRow.sort_order ?? null,
		};
	}, [taskRow]);

	const selectedThread = useMemo(
		() => threads.find((t) => t.id === selectedThreadId) ?? null,
		[threads, selectedThreadId],
	);

	const handleCreateThread = useCallback(
		async (title: string, _initialPrompt?: string) => {
			const thread = await createThread(title, _initialPrompt);
			setSelectedThreadId(thread.id);
			setShowNewThreadModal(false);
			// TODO: If initialPrompt provided, send first message
		},
		[createThread],
	);

	const handleMarkTaskDone = useCallback(async () => {
		await zero.mutate(
			mutators.tasks.moveToStatus({
				id: taskId,
				status: "done",
				timestamp: Date.now(),
			}),
		);
	}, [taskId, zero]);

	// Update task handler
	const handleUpdateTask = useCallback(
		async (updates: Partial<Task>) => {
			const mutatorArgs: Parameters<typeof mutators.tasks.update>[0] = {
				id: taskId,
				timestamp: Date.now(),
			};

			// Map Task type to database fields
			if (updates.title !== undefined) {
				mutatorArgs.title = updates.title;
			}
			if (updates.description !== undefined) {
				mutatorArgs.description = updates.description;
			}
			if (updates.priority !== undefined) {
				mutatorArgs.priority =
					updates.priority === "high"
						? 3
						: updates.priority === "medium"
							? 2
							: 1;
			}
			if (updates.status !== undefined) {
				mutatorArgs.status = updates.status;
			}
			if (updates.dueDate !== undefined) {
				mutatorArgs.due_at = updates.dueDate
					? updates.dueDate.getTime()
					: undefined;
			}
			if (updates.tags !== undefined) {
				mutatorArgs.tags = updates.tags;
			}
			if (updates.agentActionable !== undefined) {
				mutatorArgs.agent_actionable = updates.agentActionable ? 1 : 0;
			}

			await zero.mutate(mutators.tasks.update(mutatorArgs));
		},
		[taskId, zero],
	);

	if (!task) {
		return (
			<div className="flex items-center justify-center h-screen">
				<p className="text-muted-foreground">Task not found</p>
			</div>
		);
	}

	return (
		<>
			<FocusLayout
				header={
					<div className="flex items-center justify-between px-4 py-2 border-b">
						<div className="flex items-center gap-2">
							<Link to="/tasks/$view" params={{ view: "today" }}>
								<Button variant="ghost" size="sm" className="gap-1">
									<ArrowLeft className="h-4 w-4" />
									<span className="text-sm text-muted-foreground">Tasks</span>
								</Button>
							</Link>
						</div>
						<div className="flex items-center gap-2">
							{task.status !== "done" && (
								<Button
									variant="default"
									size="sm"
									onClick={handleMarkTaskDone}
								>
									<Check className="h-4 w-4 mr-1" />
									Mark done
								</Button>
							)}
						</div>
					</div>
				}
				main={
					<TaskDetailView
						task={task}
						threads={threads}
						activeThreads={activeThreads}
						waitingThreads={waitingThreads}
						completedThreads={completedThreads}
						selectedThreadId={selectedThreadId}
						onSelectThread={setSelectedThreadId}
						onNewThread={() => setShowNewThreadModal(true)}
						onUpdateTask={handleUpdateTask}
					/>
				}
				propertiesPanel={
					<TaskPropertiesPanel task={task} onUpdateTask={handleUpdateTask} />
				}
				panel={
					selectedThread && (
						<ThreadPanel
							thread={selectedThread}
							taskId={taskId}
							onClose={() => setSelectedThreadId(null)}
							onResume={resumeThread}
						/>
					)
				}
			/>

			<NewThreadModal
				open={showNewThreadModal}
				onOpenChange={setShowNewThreadModal}
				onCreateThread={handleCreateThread}
				taskTitle={task.title}
			/>
		</>
	);
}
