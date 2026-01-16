/**
 * TaskColumn - Linear-style Kanban column with drop support
 *
 * Matches Linear's clean design:
 * - Transparent column background
 * - Simple header with status icon and count
 * - Compact card layout
 * - Droppable area for kanban drag and drop
 */

import { useDroppable } from "@dnd-kit/core";
import {
	SortableContext,
	verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import {
	CheckCircle2,
	Circle,
	CircleDashed,
	CircleDot,
	MoreHorizontal,
	Plus,
} from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import type { TaskWithExecution } from "@/hooks/use-orchestrator-data";
import { cn } from "@/lib/utils";
import { OrchestratorTaskCard } from "./OrchestratorTaskCard";

export type ColumnId =
	| "planning"
	| "todo"
	| "in-progress"
	| "in-review"
	| "done";

interface TaskColumnProps {
	id: ColumnId;
	title: string;
	tasks: TaskWithExecution[];
	variant?: "default" | "primary" | "warning" | "success" | "muted";
	emptyMessage: string;
	onTaskClick?: (task: TaskWithExecution) => void;
}

const variantConfig = {
	default: {
		icon: Circle,
		iconClass: "text-muted-foreground",
		dropClass: "bg-muted/20 border-muted-foreground/30",
	},
	primary: {
		icon: CircleDot,
		iconClass: "text-yellow-500",
		dropClass: "bg-yellow-500/10 border-yellow-500/50",
	},
	warning: {
		icon: CircleDashed,
		iconClass: "text-blue-500",
		dropClass: "bg-blue-500/10 border-blue-500/50",
	},
	success: {
		icon: CheckCircle2,
		iconClass: "text-purple-500",
		dropClass: "bg-purple-500/10 border-purple-500/50",
	},
	muted: {
		icon: Circle,
		iconClass: "text-muted-foreground",
		dropClass: "bg-muted/20 border-muted-foreground/30",
	},
};

export function TaskColumn({
	id,
	title,
	tasks,
	variant = "default",
	emptyMessage,
	onTaskClick,
}: TaskColumnProps) {
	const config = variantConfig[variant];
	const Icon = config.icon;

	// Make column droppable
	const { setNodeRef, isOver } = useDroppable({
		id,
		data: {
			type: "column",
			columnId: id,
		},
	});

	// Get task IDs for sortable context
	const taskIds = useMemo(() => tasks.map((task) => task.id), [tasks]);

	return (
		<div className="flex-shrink-0 w-72 flex flex-col">
			{/* Linear-style header */}
			<div className="flex items-center gap-2 px-2 py-2 mb-1">
				<Icon className={cn("h-4 w-4", config.iconClass)} />
				<span className="text-sm font-medium text-foreground">{title}</span>
				<span className="text-sm text-muted-foreground">{tasks.length}</span>
				<div className="flex-1" />
				<Button
					variant="ghost"
					size="icon"
					className="h-6 w-6 text-muted-foreground hover:text-foreground"
				>
					<MoreHorizontal className="h-4 w-4" />
				</Button>
				<Button
					variant="ghost"
					size="icon"
					className="h-6 w-6 text-muted-foreground hover:text-foreground"
				>
					<Plus className="h-4 w-4" />
				</Button>
			</div>

			{/* Droppable cards area */}
			<div
				ref={setNodeRef}
				className={cn(
					"flex-1 space-y-0.5 overflow-y-auto px-1 py-1 rounded-lg transition-all duration-200 min-h-[200px] border-2 border-dashed border-transparent",
					isOver && cn("scale-[1.01] shadow-inner", config.dropClass),
				)}
			>
				<SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
					{tasks.length === 0 ? (
						<p className="text-sm text-muted-foreground text-center py-8 px-4">
							{emptyMessage}
						</p>
					) : (
						tasks.map((task) => (
							<OrchestratorTaskCard
								key={task.id}
								task={task}
								onClick={onTaskClick ? () => onTaskClick(task) : undefined}
							/>
						))
					)}
				</SortableContext>
			</div>
		</div>
	);
}
