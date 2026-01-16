/**
 * SelectableTaskList - Task list with multi-select and bulk actions
 *
 * Selection pattern (no separate checkbox to avoid confusion with completion):
 * - Cmd/Ctrl+click: Toggle selection on single task
 * - Shift+click: Range select from last clicked
 * - Normal click: Open task details (unless items are selected, then toggles selection)
 * - Completion checkbox: Toggle task completion (unchanged)
 *
 * When items are selected, a bulk action bar appears at the bottom.
 */

import { format, isPast, isThisWeek, isToday, isTomorrow } from "date-fns";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { RichTextContent } from "@/components/ui/rich-text-content";
import { useTaskSelection } from "@/hooks/use-task-selection";
import { useTasks } from "@/hooks/use-tasks";
import { cn } from "@/lib/utils";
import type { Task, TaskStatus } from "@/types/task";
import { BulkActionBar } from "./BulkActionBar";

interface SelectableTaskListProps {
	tasks: Task[];
	onTaskClick?: (task: Task) => void;
	title?: string;
	emptyMessage?: string;
}

const priorityColors = {
	high: "bg-red-500",
	medium: "bg-yellow-500",
	low: "bg-green-500",
};

function getDueDateLabel(date: Date): { label: string; className: string } {
	if (isPast(date) && !isToday(date)) {
		return { label: "Overdue", className: "text-red-600 font-medium" };
	}
	if (isToday(date)) {
		return { label: "Today", className: "text-orange-600 font-medium" };
	}
	if (isTomorrow(date)) {
		return { label: "Tomorrow", className: "text-blue-600" };
	}
	if (isThisWeek(date)) {
		return { label: format(date, "EEEE"), className: "text-muted-foreground" };
	}
	return {
		label: format(date, "MMM d"),
		className: "text-muted-foreground",
	};
}

export function SelectableTaskList({
	tasks,
	onTaskClick,
	title,
	emptyMessage = "No tasks",
}: SelectableTaskListProps) {
	const { moveToStatus, deleteTask, toggleComplete } = useTasks();

	const taskIds = useMemo(() => tasks.map((t) => t.id), [tasks]);

	const {
		selectedCount,
		toggleSelection,
		selectAll,
		clearSelection,
		isSelected,
		isAllSelected,
	} = useTaskSelection({ taskIds });

	const handleRowClick = (task: Task, e: React.MouseEvent) => {
		// If clicking the completion checkbox, don't handle row click
		if ((e.target as HTMLElement).closest("[data-completion-checkbox]")) {
			return;
		}

		const isMeta = e.metaKey || e.ctrlKey;
		const isShift = e.shiftKey;

		// Cmd/Ctrl+click or Shift+click: selection behavior
		if (isMeta || isShift) {
			e.preventDefault();
			toggleSelection(task.id, isShift);
			return;
		}

		// If items are selected and clicking without modifier, clear and open
		// Or just open if nothing selected
		if (selectedCount > 0) {
			// If clicking a selected item, deselect it
			if (isSelected(task.id)) {
				toggleSelection(task.id, false);
				return;
			}
			// If clicking unselected item while others are selected, clear and open
			clearSelection();
		}

		onTaskClick?.(task);
	};

	const handleCompletionChange = (taskId: string) => {
		toggleComplete(taskId);
	};

	const handleBulkMoveToStatus = async (status: TaskStatus) => {
		const selectedIds = tasks.filter((t) => isSelected(t.id)).map((t) => t.id);
		const promises = selectedIds.map((id) => moveToStatus(id, status));
		await Promise.all(promises);
		clearSelection();
	};

	const handleBulkDelete = async () => {
		const selectedIds = tasks.filter((t) => isSelected(t.id)).map((t) => t.id);
		const promises = selectedIds.map((id) => deleteTask(id));
		await Promise.all(promises);
		clearSelection();
	};

	if (tasks.length === 0) {
		return (
			<Card>
				<CardContent className="py-8 text-center text-muted-foreground">
					{emptyMessage}
				</CardContent>
			</Card>
		);
	}

	return (
		<>
			<Card>
				{title && (
					<CardHeader className="pb-2">
						<div className="flex items-center justify-between">
							<CardTitle className="text-base">{title}</CardTitle>
							{selectedCount > 0 && (
								<div className="flex items-center gap-2 text-xs text-muted-foreground">
									<span>{selectedCount} selected</span>
									<button
										type="button"
										onClick={clearSelection}
										className="hover:text-foreground underline"
									>
										Clear
									</button>
								</div>
							)}
						</div>
					</CardHeader>
				)}
				<CardContent className={cn(!title && "pt-4")}>
					{/* Selection hint - show when nothing selected */}
					{selectedCount === 0 && (
						<div className="text-xs text-muted-foreground mb-2 px-3">
							Tip: {navigator.platform.includes("Mac") ? "⌘" : "Ctrl"}+click to
							select multiple tasks
						</div>
					)}

					{/* Selection controls - show when items selected */}
					{selectedCount > 0 && (
						<div className="flex items-center gap-3 px-3 py-2 mb-2 bg-primary/5 rounded-md">
							<span className="text-sm font-medium">
								{selectedCount} selected
							</span>
							<button
								type="button"
								onClick={() => (isAllSelected ? clearSelection() : selectAll())}
								className="text-xs text-primary hover:underline"
							>
								{isAllSelected ? "Deselect all" : "Select all"}
							</button>
						</div>
					)}

					<div className="divide-y divide-border/50">
						{tasks.map((task) => {
							const dueDateInfo = task.dueDate
								? getDueDateLabel(task.dueDate)
								: null;
							const selected = isSelected(task.id);

							return (
								<button
									type="button"
									key={task.id}
									className={cn(
										"flex items-center gap-3 px-3 py-2.5 rounded-md hover:bg-muted/50 cursor-pointer group transition-colors w-full text-left",
										selected && "bg-primary/10 hover:bg-primary/15",
										task.completed && "opacity-50",
									)}
									onClick={(e) => handleRowClick(task, e)}
								>
									{/* Completion checkbox */}
									{/* biome-ignore lint/a11y/useKeyWithClickEvents: parent button handles keyboard */}
									{/* biome-ignore lint/a11y/noStaticElementInteractions: stop propagation wrapper */}
									<div
										data-completion-checkbox
										onClick={(e) => e.stopPropagation()}
									>
										<Checkbox
											checked={task.completed}
											onCheckedChange={() => handleCompletionChange(task.id)}
											className={cn(
												selected &&
													"border-primary data-[state=unchecked]:bg-primary/10",
											)}
										/>
									</div>

									{/* Priority indicator */}
									<div
										className={cn(
											"w-2 h-2 rounded-full flex-shrink-0",
											priorityColors[task.priority],
										)}
									/>

									{/* Task content */}
									<div className="flex-1 min-w-0">
										<div
											className={cn(
												"font-medium truncate",
												task.completed && "line-through",
											)}
										>
											{task.title}
										</div>
										{task.description && (
											<RichTextContent
												content={task.description}
												truncate
												className="text-sm text-muted-foreground"
											/>
										)}
									</div>

									{/* Selection indicator */}
									{selected && (
										<div className="w-1.5 h-1.5 rounded-full bg-primary flex-shrink-0" />
									)}

									{/* Tags and due date */}
									<div className="flex items-center gap-2 flex-shrink-0">
										{task.tags?.slice(0, 2).map((tag) => (
											<Badge
												key={tag}
												variant="outline"
												className="text-xs hidden sm:inline-flex"
											>
												{tag}
											</Badge>
										))}
										{dueDateInfo && (
											<span
												className={cn(
													"text-sm whitespace-nowrap",
													dueDateInfo.className,
												)}
											>
												{dueDateInfo.label}
											</span>
										)}
									</div>
								</button>
							);
						})}
					</div>
				</CardContent>
			</Card>

			{/* Bulk action bar */}
			<BulkActionBar
				selectedCount={selectedCount}
				onMoveToStatus={handleBulkMoveToStatus}
				onDelete={handleBulkDelete}
				onClearSelection={clearSelection}
			/>
		</>
	);
}
