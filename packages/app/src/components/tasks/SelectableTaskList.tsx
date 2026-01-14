/**
 * SelectableTaskList - Task list with multi-select and bulk actions
 *
 * Features:
 * - Click checkbox to select/deselect
 * - Shift+click for range selection
 * - Bulk action bar for selected tasks
 * - Select all toggle
 */

import { format, isPast, isThisWeek, isToday, isTomorrow } from "date-fns";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useTasks } from "@/hooks/use-tasks";
import { useTaskSelection } from "@/hooks/use-task-selection";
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
	const { moveToStatus, deleteTask } = useTasks();

	const taskIds = useMemo(() => tasks.map((t) => t.id), [tasks]);

	const {
		selectedIds,
		selectedCount,
		toggleSelection,
		selectAll,
		clearSelection,
		isSelected,
		isAllSelected,
	} = useTaskSelection({ taskIds });

	const handleRowClick = (task: Task, e: React.MouseEvent) => {
		// If clicking the selection checkbox area, don't trigger task click
		if ((e.target as HTMLElement).closest('[data-selection-checkbox]')) {
			return;
		}
		onTaskClick?.(task);
	};

	const handleCheckboxClick = (taskId: string, e: React.MouseEvent) => {
		e.stopPropagation();
		toggleSelection(taskId, e.shiftKey);
	};

	const handleBulkMoveToStatus = async (status: TaskStatus) => {
		const promises = [...selectedIds].map((id) => moveToStatus(id, status));
		await Promise.all(promises);
		clearSelection();
	};

	const handleBulkDelete = async () => {
		const promises = [...selectedIds].map((id) => deleteTask(id));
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
							<div className="flex items-center gap-2">
								<button
									type="button"
									onClick={() => (isAllSelected ? clearSelection() : selectAll())}
									className="text-xs text-muted-foreground hover:text-foreground"
								>
									{isAllSelected ? "Deselect all" : "Select all"}
								</button>
							</div>
						</div>
					</CardHeader>
				)}
				<CardContent className={cn(!title && "pt-4")}>
					{/* Select all row when no title */}
					{!title && (
						<div className="flex items-center gap-3 px-3 py-2 border-b mb-1">
							<Checkbox
								checked={isAllSelected}
								onCheckedChange={() =>
									isAllSelected ? clearSelection() : selectAll()
								}
							/>
							<span className="text-sm text-muted-foreground">
								{isAllSelected
									? `All ${tasks.length} selected`
									: `Select all (${tasks.length})`}
							</span>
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
										selected && "bg-primary/5",
										task.completed && "opacity-50",
									)}
									onClick={(e) => handleRowClick(task, e)}
								>
									{/* Selection checkbox - using span with onClick since parent button handles keyboard */}
									{/* biome-ignore lint/a11y/useKeyWithClickEvents: parent button handles keyboard */}
									{/* biome-ignore lint/a11y/noStaticElementInteractions: intentional click target */}
									<span
										data-selection-checkbox
										onClick={(e) => handleCheckboxClick(task.id, e)}
									>
										<Checkbox checked={selected} tabIndex={-1} />
									</span>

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
											<div className="text-sm text-muted-foreground line-clamp-1">
												{task.description}
											</div>
										)}
									</div>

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
