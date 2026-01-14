/**
 * Tasks route - GTD-style task management interface
 *
 * Features two views:
 * - List view: GTD-focused with Inbox and Next Actions sections
 * - Board view: Eisenhower Matrix for prioritization
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads data using context.zero.run()
 * - Same query used in loader and component for instant navigation
 */

import {
	createFileRoute,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { TaskBoard } from "@/components/tasks/TaskBoard";
import {
	TaskDetailModal,
	type TaskFormData,
} from "@/components/tasks/TaskDetailModal";
import {
	type TaskFilterState,
	TaskFilters,
} from "@/components/tasks/TaskFilters";
import { TaskInbox } from "@/components/tasks/TaskInbox";
import { TaskList } from "@/components/tasks/TaskList";
import { ViewSwitcher } from "@/components/tasks/ViewSwitcher";
import { Button } from "@/components/ui/button";
import { useTasks } from "@/hooks";
import { queries } from "@/store/zero";
import type { Task } from "@/types/task";

export const Route = createFileRoute("/tasks/")({
	component: TasksPage,
	// Zero doesn't support SSR - disable it for this route
	ssr: false,
	validateSearch: (search: Record<string, unknown>) => {
		return {
			view: (search.view as "board" | "list") || "list",
		};
	},
	// Preload task data when this route is about to be visited
	// This runs on hover/viewport enter thanks to defaultPreload: 'viewport'
	loader: async ({ context }) => {
		// Preload active tasks - same query used in the component
		// Guard against Zero not being initialized yet (first render before ZeroInit runs)
		context.zero?.run(queries.tasks.active());
	},
});

function TasksPage() {
	const navigate = useNavigate();
	const { view } = useSearch({ from: "/tasks/" });
	const {
		tasks,
		createTask,
		updateTask,
		deleteTask,
		moveToQuadrant,
		toggleComplete,
		updateSortOrder,
	} = useTasks();

	const [selectedTask, setSelectedTask] = useState<Task | null>(null);
	const [detailModalOpen, setDetailModalOpen] = useState(false);
	const [filters, setFilters] = useState<TaskFilterState>({
		priorities: [],
		quadrants: [],
		showCompleted: true,
		showActive: true,
	});

	// Apply filters to tasks
	const filteredTasks = useMemo(() => {
		return tasks.filter((task) => {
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

			// Filter by quadrant (if any selected)
			if (
				filters.quadrants.length > 0 &&
				!filters.quadrants.includes(task.quadrant)
			) {
				return false;
			}

			return true;
		});
	}, [tasks, filters]);

	const handleViewChange = (newView: "board" | "list") => {
		navigate({
			to: "/tasks",
			search: { view: newView },
		});
	};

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
		<div className="container mx-auto py-4 px-4 space-y-4 max-w-6xl">
			{/* Header */}
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<h1 className="text-lg font-medium tracking-tight">Tasks</h1>
					<span className="text-muted-foreground text-sm">/</span>
					<p className="text-sm text-muted-foreground">
						{view === "list" ? "GTD" : "Eisenhower Matrix"}
					</p>
				</div>
				<div className="flex items-center gap-2">
					<TaskFilters filters={filters} onFiltersChange={setFilters} />
					<ViewSwitcher view={view} onViewChange={handleViewChange} />
					<Button onClick={handleNewTask} size="sm" className="h-8">
						<Plus className="mr-1.5 h-3.5 w-3.5" />
						New Task
					</Button>
				</div>
			</div>

			{/* Main Content */}
			{view === "board" ? (
				<div className="space-y-4">
					<TaskBoard
						tasks={filteredTasks}
						onMoveTask={moveToQuadrant}
						onTaskClick={handleTaskClick}
					/>
					<TaskInbox tasks={filteredTasks} onTaskClick={handleTaskClick} />
				</div>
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
	);
}
