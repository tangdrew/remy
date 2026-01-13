/**
 * TaskInbox - Display inbox tasks below the board
 */

import { Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { Task } from "@/types/task";
import { TaskCard } from "./TaskCard";

interface TaskInboxProps {
	tasks: Task[];
	onTaskClick?: (task: Task) => void;
}

export function TaskInbox({ tasks, onTaskClick }: TaskInboxProps) {
	const inboxTasks = tasks.filter(
		(task) => task.quadrant === "inbox" && !task.completed,
	);

	if (inboxTasks.length === 0) {
		return null;
	}

	return (
		<Card className="p-4 mt-6">
			<div className="flex items-center gap-2 mb-4">
				<Inbox className="h-5 w-5 text-muted-foreground" />
				<h2 className="font-semibold text-lg">Inbox</h2>
				<Badge variant="secondary">{inboxTasks.length}</Badge>
			</div>
			<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
				{inboxTasks.map((task) => (
					<TaskCard
						key={task.id}
						task={task}
						onClick={() => onTaskClick?.(task)}
					/>
				))}
			</div>
		</Card>
	);
}
