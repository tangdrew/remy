/**
 * QuadrantGrid - Eisenhower Matrix grid component
 * Displays tasks in a 2x2 grid based on importance and urgency
 */

import type { TaskState } from "@remy/core/state/schema";
import { TaskItem } from "./TaskItem";
import { cn } from "@/lib/utils";

interface QuadrantGridProps {
	doTasks: TaskState[];
	scheduleTasks: TaskState[];
	delegateTasks: TaskState[];
	dropTasks: TaskState[];
	onTaskClick?: (task: TaskState) => void;
	onTaskToggle?: (task: TaskState) => void;
}

interface QuadrantProps {
	title: string;
	subtitle: string;
	tasks: TaskState[];
	onTaskClick?: (task: TaskState) => void;
	onTaskToggle?: (task: TaskState) => void;
	colorClass: string;
}

function Quadrant({ title, subtitle, tasks, onTaskClick, onTaskToggle, colorClass }: QuadrantProps) {
	return (
		<div className={cn("flex flex-col border rounded-lg", colorClass)}>
			{/* Header */}
			<div className="p-4 border-b bg-background/50 backdrop-blur-sm">
				<h3 className="font-semibold text-lg">{title}</h3>
				<p className="text-xs text-muted-foreground">{subtitle}</p>
				<span className="text-xs text-muted-foreground mt-1 inline-block">
					{tasks.length} {tasks.length === 1 ? "task" : "tasks"}
				</span>
			</div>

			{/* Task List - Auto height on mobile (stacked), scrollable on desktop (grid) */}
			<div className="flex-1 p-4 space-y-1 overflow-y-auto min-h-[150px] xl:max-h-[600px]">
				{tasks.length === 0 ? (
					<div className="flex items-center justify-center h-20">
						<p className="text-muted-foreground text-sm opacity-50">No tasks</p>
					</div>
				) : (
					tasks.map((task) => (
						<TaskItem 
							key={task.id} 
							task={task} 
							onClick={onTaskClick}
							onToggle={onTaskToggle}
						/>
					))
				)}
			</div>
		</div>
	);
}

export function QuadrantGrid({
	doTasks,
	scheduleTasks,
	delegateTasks,
	dropTasks,
	onTaskClick,
	onTaskToggle,
}: QuadrantGridProps) {
	return (
		<div className="grid grid-cols-1 xl:grid-cols-2 gap-6 pb-8">
			{/* Q1: DO - Important & Urgent */}
			<Quadrant
				title="DO"
				subtitle="Important & Urgent"
				tasks={doTasks}
				onTaskClick={onTaskClick}
				onTaskToggle={onTaskToggle}
				colorClass="border-red-500/30 bg-red-500/5"
			/>

			{/* Q2: SCHEDULE - Important & Not Urgent */}
			<Quadrant
				title="SCHEDULE"
				subtitle="Important & Not Urgent"
				tasks={scheduleTasks}
				onTaskClick={onTaskClick}
				onTaskToggle={onTaskToggle}
				colorClass="border-blue-500/30 bg-blue-500/5"
			/>

			{/* Q3: DELEGATE - Not Important & Urgent */}
			<Quadrant
				title="DELEGATE"
				subtitle="Not Important & Urgent"
				tasks={delegateTasks}
				onTaskClick={onTaskClick}
				onTaskToggle={onTaskToggle}
				colorClass="border-yellow-500/30 bg-yellow-500/5"
			/>

			{/* Q4: DROP - Not Important & Not Urgent */}
			<Quadrant
				title="DROP"
				subtitle="Not Important & Not Urgent"
				tasks={dropTasks}
				onTaskClick={onTaskClick}
				onTaskToggle={onTaskToggle}
				colorClass="border-gray-500/30 bg-gray-500/5"
			/>
		</div>
	);
}
