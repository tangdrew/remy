/**
 * TaskCard - Draggable task card for the board view
 */

import { useDraggable } from "@dnd-kit/core";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

interface TaskCardProps {
	task: Task;
	onClick?: () => void;
}

const priorityColors = {
	high: "bg-red-500",
	medium: "bg-yellow-500",
	low: "bg-green-500",
};

export function TaskCard({ task, onClick }: TaskCardProps) {
	const { attributes, listeners, setNodeRef, transform, isDragging } =
		useDraggable({
			id: task.id,
			data: { task },
		});

	const style = transform
		? {
				transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
			}
		: undefined;

	const priorityColor = priorityColors[task.priority].replace("bg-", "border-");
	
	return (
		<div
			ref={setNodeRef}
			style={style}
			{...attributes}
			{...listeners}
			className={cn(
				"group relative flex items-start gap-3 p-3 rounded-lg border border-transparent hover:bg-muted/50 hover:shadow-sm hover:border-border/30 active:bg-muted active:scale-[0.99] transition-all cursor-default select-none bg-background",
				isDragging && "z-50 opacity-90 shadow-lg scale-105 bg-background border-border/50 rotate-1",
			)}
			onClick={onClick}
		>
			{/* Priority "Checkbox" Indicator */}
			<div className={cn(
				"mt-0.5 w-4 h-4 rounded-[4px] border-[1.5px] flex-shrink-0 transition-colors opacity-40 group-hover:opacity-100",
				priorityColor,
				"border-muted-foreground/30 group-hover:border-foreground/40"
			)} />

			<div className="flex-1 min-w-0 flex flex-col gap-1.5">
				<h3 className="text-sm text-foreground/90 font-medium leading-tight group-hover:text-foreground transition-colors">
					{task.title}
				</h3>

				<div className="flex items-center gap-2 text-[10px] text-muted-foreground/60 font-mono">
					{task.dueDate && (
						<span className={cn(
							"flex items-center gap-1",
							new Date(task.dueDate) < new Date() && "text-red-500/70"
						)}>
							{format(task.dueDate, "MMM d")}
						</span>
					)}
					
				{Array.isArray(task.tags) && task.tags.length > 0 && (
					<>
						{task.dueDate && <span>•</span>}
						<div className="flex gap-1.5">
							{task.tags.slice(0, 3).map((tag) => (
								<span key={tag} className="opacity-70 hover:opacity-100 transition-opacity">
									#{tag}
								</span>
							))}
						</div>
					</>
				)}

					{task.agentActionable && (
						<span className="ml-auto text-primary/70 font-medium tracking-tight">
							AGENT
						</span>
					)}
				</div>
			</div>
		</div>
	);
}
