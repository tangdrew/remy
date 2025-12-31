/**
 * TaskMentionChip - Renders task mentions as styled chips
 * 
 * Displays @task[id](title) mentions as inline badge components
 * with task status information available on hover.
 */

import { useTask } from "@/store";
import { cn } from "@/lib/utils";

interface TaskMentionChipProps {
	taskId: string;
	title: string;
}

export function TaskMentionChip({ taskId, title }: TaskMentionChipProps) {
	const task = useTask(taskId);

	return (
		<span
			className={cn(
				"inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs",
				"bg-primary/10 text-primary border border-primary/20",
				"cursor-pointer hover:bg-primary/20 transition-colors",
			)}
			title={task ? `Status: ${task.status}` : "Task not found"}
		>
			<span className="font-medium">{title}</span>
		</span>
	);
}
