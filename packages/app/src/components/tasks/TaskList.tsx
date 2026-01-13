/**
 * TaskList - Table view of all tasks
 */

import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

interface TaskListProps {
	tasks: Task[];
	onTaskClick?: (task: Task) => void;
	onToggleComplete?: (taskId: string) => void;
}

const priorityColors = {
	high: "bg-red-500",
	medium: "bg-yellow-500",
	low: "bg-green-500",
};

const quadrantLabels = {
	"do-first": "Do First",
	schedule: "Schedule",
	delegate: "Delegate",
	delete: "Delete",
	inbox: "Inbox",
};

export function TaskList({
	tasks,
	onTaskClick,
	onToggleComplete,
}: TaskListProps) {
	const activeTasks = tasks.filter((task) => !task.completed);

	return (
		<div className="rounded-md border">
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead className="w-12"></TableHead>
						<TableHead>Task</TableHead>
						<TableHead className="w-32">Quadrant</TableHead>
						<TableHead className="w-24">Priority</TableHead>
						<TableHead className="w-32">Due Date</TableHead>
						<TableHead className="w-48">Tags</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{activeTasks.length === 0 ? (
						<TableRow>
							<TableCell
								colSpan={6}
								className="text-center text-muted-foreground py-8"
							>
								No tasks yet. Create one to get started!
							</TableCell>
						</TableRow>
					) : (
						activeTasks.map((task) => (
							<TableRow
								key={task.id}
								className="cursor-pointer hover:bg-muted/50"
								onClick={() => onTaskClick?.(task)}
							>
								<TableCell onClick={(e) => e.stopPropagation()}>
									<Checkbox
										checked={task.completed}
										onCheckedChange={() => onToggleComplete?.(task.id)}
									/>
								</TableCell>
								<TableCell>
									<div className="flex items-start gap-2">
										<div
											className={cn(
												"w-2 h-2 rounded-full mt-1.5 flex-shrink-0",
												priorityColors[task.priority],
											)}
										/>
										<div>
											<div className="font-medium">{task.title}</div>
											{task.description && (
												<div className="text-sm text-muted-foreground line-clamp-1">
													{task.description}
												</div>
											)}
										</div>
									</div>
								</TableCell>
								<TableCell>
									<Badge variant="outline">
										{quadrantLabels[task.quadrant]}
									</Badge>
								</TableCell>
								<TableCell>
									<span className="capitalize text-sm">{task.priority}</span>
								</TableCell>
								<TableCell>
									{task.dueDate ? (
										<span className="text-sm">
											{format(task.dueDate, "MMM d, yyyy")}
										</span>
									) : (
										<span className="text-sm text-muted-foreground">-</span>
									)}
								</TableCell>
								<TableCell>
									<div className="flex flex-wrap gap-1">
										{task.agentActionable && (
											<Badge variant="secondary" className="text-xs">
												Agent
											</Badge>
										)}
										{task.tags.map((tag) => (
											<Badge key={tag} variant="outline" className="text-xs">
												{tag}
											</Badge>
										))}
									</div>
								</TableCell>
							</TableRow>
						))
					)}
				</TableBody>
			</Table>
		</div>
	);
}
