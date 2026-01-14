/**
 * TaskQuadrant - Droppable area for task cards in the Eisenhower matrix
 */

import { useDroppable } from "@dnd-kit/core";
import { AlertCircle, Calendar, Trash2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import type { TaskQuadrant as QuadrantType, Task } from "@/types/task";
import { TaskCard } from "./TaskCard";

interface TaskQuadrantProps {
	quadrant: QuadrantType;
	tasks: Task[];
	onTaskClick?: (task: Task) => void;
}

const quadrantConfig = {
	"do-first": {
		title: "Do First",
		icon: AlertCircle,
		color: "border-border/60 hover:border-border",
		headerColor: "text-foreground",
	},
	schedule: {
		title: "Schedule",
		icon: Calendar,
		color: "border-border/60 hover:border-border",
		headerColor: "text-foreground",
	},
	delegate: {
		title: "Delegate",
		icon: Users,
		color: "border-border/60 hover:border-border",
		headerColor: "text-foreground",
	},
	delete: {
		title: "Delete",
		icon: Trash2,
		color: "border-border/60 hover:border-border",
		headerColor: "text-foreground",
	},
	inbox: {
		title: "Inbox",
		icon: AlertCircle,
		color: "border-border/60 hover:border-border",
		headerColor: "text-foreground",
	},
};

export function TaskQuadrant({
	quadrant,
	tasks,
	onTaskClick,
}: TaskQuadrantProps) {
	const { setNodeRef, isOver } = useDroppable({
		id: quadrant,
		data: { quadrant },
	});

	const config = quadrantConfig[quadrant];

	return (
		<div
			ref={setNodeRef}
			className={cn(
				"group flex flex-col gap-0 rounded-lg p-0 transition-colors min-h-[150px]",
				isOver && "bg-muted/10",
			)}
		>
			<div className="flex items-center gap-2 mb-2 px-1 py-1 sticky top-0 bg-background/95 backdrop-blur z-10 border-b border-transparent group-hover:border-border/40 transition-colors">
				<h2
					className={cn(
						"font-semibold text-sm tracking-tight",
						config.headerColor.replace("text-foreground", "text-foreground/90"),
					)}
				>
					{config.title}
				</h2>
				<span className="ml-auto text-[10px] font-mono text-muted-foreground/40 font-medium">
					{tasks.length}
				</span>
			</div>

			<div className="space-y-0.5 flex-1 px-0.5 pb-2">
				{tasks.map((task) => (
					<TaskCard
						key={task.id}
						task={task}
						onClick={() => onTaskClick?.(task)}
					/>
				))}
				{tasks.length === 0 && (
					<div className="h-full min-h-[60px] flex items-center justify-center border-2 border-dashed border-border/20 rounded-md m-1">
						<span className="text-[10px] text-muted-foreground/30 font-mono uppercase tracking-widest">
							Empty
						</span>
					</div>
				)}
			</div>
		</div>
	);
}
