import { ReactNode, useState, useMemo } from "react";
import { TaskList } from "./TaskList";
import { TaskDetailModal } from "./TaskDetailModal";
import { TaskSortFilter } from "./TaskSortFilter";
import { InlineTaskAdd } from "./InlineTaskAdd";
import type { TaskState } from "@remy/core/state/schema";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ChevronLeft } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
	type SortOption,
	type FilterOption,
	sortAndFilterTasks,
	extractAllTags,
} from "@/lib/task-utils";

interface TaskViewProps {
	title: string;
	icon?: ReactNode;
	tasks: TaskState[];
	emptyMessage?: string;
	headerAction?: ReactNode;
	className?: string;
	/** Default sort options for this view */
	defaultSort?: SortOption[];
	/** Whether to show filtering UI (default: true) */
	showFilters?: boolean;
	/** Whether to show sorting UI (default: true) */
	showSort?: boolean;
	/** Show created date on task items */
	showCreatedDate?: boolean;
	/** Show completed date on task items (for logbook) */
	showCompletedDate?: boolean;
	/** Whether to show inline task add at the top (default: true) */
	showInlineAdd?: boolean;
	/** Default status for newly created tasks */
	defaultNewTaskStatus?: "inbox" | "todo";
}

export function TaskView({
	title,
	icon,
	tasks,
	emptyMessage,
	headerAction,
	className,
	defaultSort = [{ field: "due_at", direction: "asc" }, { field: "created_at", direction: "desc" }],
	showFilters = true,
	showSort = true,
	showCreatedDate = false,
	showCompletedDate = false,
	showInlineAdd = true,
	defaultNewTaskStatus = "inbox",
}: TaskViewProps) {
	const [selectedTask, setSelectedTask] = useState<TaskState | null>(null);
	const [isModalOpen, setIsModalOpen] = useState(false);
	const [sort, setSort] = useState<SortOption[]>(defaultSort);
	const [filters, setFilters] = useState<FilterOption[]>([]);
	const isMobile = !useMediaQuery("(min-width: 768px)");

	// Extract all available tags from tasks for the filter UI
	const availableTags = useMemo(() => extractAllTags(tasks), [tasks]);

	// Check if manual sort mode is enabled
	const isManualSort = sort.length > 0 && sort[0].field === "sort_order";

	// Apply sorting and filtering
	const processedTasks = useMemo(
		() => sortAndFilterTasks(tasks, sort, filters),
		[tasks, sort, filters]
	);

	const handleTaskClick = (task: TaskState) => {
		setSelectedTask(task);
		setIsModalOpen(true);
	};

	const handleModalClose = (open: boolean) => {
		setIsModalOpen(open);
		if (!open) {
			// Clear selection after animation completes
			setTimeout(() => setSelectedTask(null), 200);
		}
	};

	return (
		<div
			className={cn(
				"flex flex-col h-full max-w-4xl mx-auto px-4 py-4 md:px-8 md:py-8",
				className,
			)}
		>
			<div className="flex items-center gap-3 mb-4">
				{isMobile && (
					<Button
						variant="ghost"
						size="icon"
						className="-ml-2 mr-1 text-muted-foreground"
						asChild
					>
						<Link to="/tasks">
							<ChevronLeft className="w-6 h-6" />
						</Link>
					</Button>
				)}
				{icon && <div className="text-primary">{icon}</div>}
				<h1 className="text-2xl font-bold tracking-tight">{title}</h1>
				{headerAction && <div className="ml-auto">{headerAction}</div>}
			</div>

			{/* Sort and Filter Controls */}
			{(showSort || showFilters) && (
				<div className="flex items-center justify-between mb-4">
					<TaskSortFilter
						sort={sort}
						onSortChange={setSort}
						filters={filters}
						onFiltersChange={showFilters ? setFilters : undefined}
						availableTags={availableTags}
						showFilters={showFilters}
					/>
					{processedTasks.length !== tasks.length && (
						<span className="text-xs text-muted-foreground">
							{processedTasks.length} of {tasks.length}
						</span>
					)}
				</div>
			)}

			<div className="flex-1 overflow-auto">
				{/* Inline task add */}
				{showInlineAdd && (
					<div className="mb-2">
						<InlineTaskAdd
							defaultStatus={defaultNewTaskStatus}
							placeholder="New To-Do"
						/>
					</div>
				)}

				<TaskList
					tasks={processedTasks}
					emptyMessage={emptyMessage}
					onTaskClick={handleTaskClick}
					showCreatedDate={showCreatedDate}
					showCompletedDate={showCompletedDate}
					sortable={isManualSort}
				/>
			</div>

			<TaskDetailModal
				task={selectedTask}
				open={isModalOpen}
				onOpenChange={handleModalClose}
			/>
		</div>
	);
}
