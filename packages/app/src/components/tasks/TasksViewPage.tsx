/**
 * TasksViewPage - Shared component for task view routes
 *
 * Features:
 * - GTD-focused with Inbox and Next Actions sections
 * - Board view: Eisenhower Matrix for prioritization
 * - Used by static route files (today.tsx, inbox.tsx, etc.)
 */

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { InboxView } from "@/components/tasks/InboxView";
import { LogbookView } from "@/components/tasks/LogbookView";
import {
	TaskDetailModal,
	type TaskFormData,
} from "@/components/tasks/TaskDetailModal";
import {
	type TaskFilterState,
	TaskFilters,
} from "@/components/tasks/TaskFilters";
import { TaskList } from "@/components/tasks/TaskList";
import { TodayView } from "@/components/tasks/TodayView";
import { UpcomingView } from "@/components/tasks/UpcomingView";
import { Button } from "@/components/ui/button";
import { useTasks } from "@/hooks";
import type { Task } from "@/types/task";

export type TaskView =
	| "today"
	| "inbox"
	| "upcoming"
	| "anytime"
	| "someday"
	| "waiting"
	| "completed";

interface TasksViewPageProps {
	view: TaskView;
}

export function TasksViewPage({ view }: TasksViewPageProps) {
	const {
		tasks,
		createTask,
		updateTask,
		deleteTask,
		toggleComplete,
		updateSortOrder,
		getTasksByStatus,
	} = useTasks();

	const [selectedTask, setSelectedTask] = useState<Task | null>(null);
	const [detailModalOpen, setDetailModalOpen] = useState(false);
	const [filters, setFilters] = useState<TaskFilterState>({
		priorities: [],
		statuses: [],
		showCompleted: true,
		showActive: true,
	});

	// Get tasks based on current view
	const viewTasks = useMemo(() => {
		switch (view) {
			case "today":
			case "inbox":
			case "upcoming":
			case "anytime":
			case "someday":
			case "waiting":
				return getTasksByStatus(view);
			case "completed":
				return tasks.filter((task) => task.completed);
			default:
				return getTasksByStatus("today");
		}
	}, [view, tasks, getTasksByStatus]);

	// Apply filters to tasks
	const filteredTasks = useMemo(() => {
		return viewTasks.filter((task) => {
			// Filter by completion status
			if (!filters.showCompleted && task.completed) return false;
			if (!filters.showActive && !task.completed) return false;

			// Filter by priority (if any selected)
			if (
				filters.priorities.length > 0 &&
				!filters.priorities.includes(task.priority)
			) {
				return false;
			}

			// Filter by status (if any selected)
			if (
				filters.statuses.length > 0 &&
				!filters.statuses.includes(task.status)
			) {
				return false;
			}

			return true;
		});
	}, [viewTasks, filters]);

	const handleTaskClick = (task: Task) => {
		setSelectedTask(task);
		setDetailModalOpen(true);
	};

	const handleNewTask = () => {
		setSelectedTask(null);
		setDetailModalOpen(true);
	};

	const handleSaveTask = (formData: TaskFormData) => {
		if (selectedTask) {
			updateTask(selectedTask.id, formData);
		} else {
			createTask(formData);
		}
	};

	const handleDeleteTask = (taskId: string) => {
		deleteTask(taskId);
	};

	return (
		<div className="h-full overflow-y-auto">
			<div className="container mx-auto py-4 px-4 space-y-4 max-w-6xl">
				{/* Header */}
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-2">
						<h1 className="text-lg font-medium tracking-tight">Tasks</h1>
						<span className="text-muted-foreground text-sm">/</span>
						<p className="text-sm text-muted-foreground capitalize">{view}</p>
					</div>
					<div className="flex items-center gap-2">
						<TaskFilters filters={filters} onFiltersChange={setFilters} />
						<Button
							onClick={handleNewTask}
							size="sm"
							className="h-8 w-8 px-0 sm:w-auto sm:px-3"
						>
							<Plus className="h-4 w-4 sm:mr-1.5 sm:h-3.5 sm:w-3.5" />
							<span className="hidden sm:inline">New Task</span>
							<span className="sr-only sm:hidden">New Task</span>
						</Button>
					</div>
				</div>

				{/* Main Content */}
				{view === "today" ? (
					<TodayView
						tasks={tasks}
						onTaskClick={handleTaskClick}
						onToggleComplete={toggleComplete}
						onUpdateSortOrder={updateSortOrder}
					/>
				) : view === "inbox" ? (
					<InboxView tasks={tasks} onTaskClick={handleTaskClick} />
				) : view === "upcoming" ? (
					<UpcomingView onTaskClick={handleTaskClick} />
				) : view === "completed" ? (
					<LogbookView onTaskClick={handleTaskClick} />
				) : (
					<TaskList
						tasks={filteredTasks}
						onTaskClick={handleTaskClick}
						onToggleComplete={toggleComplete}
						onUpdateSortOrder={updateSortOrder}
					/>
				)}

				{/* Task Detail Modal */}
				<TaskDetailModal
					task={selectedTask || undefined}
					open={detailModalOpen}
					onOpenChange={setDetailModalOpen}
					onSave={handleSaveTask}
					onDelete={handleDeleteTask}
				/>
			</div>
		</div>
	);
}
