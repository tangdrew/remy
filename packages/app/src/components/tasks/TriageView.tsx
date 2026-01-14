/**
 * TriageView - Card-based inbox processing interface
 * Process inbox tasks one at a time with quick triage actions
 */

import { format } from "date-fns";
import { Calendar as CalendarIcon, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useTasks } from "@/hooks/use-tasks";
import { cn } from "@/lib/utils";
import type { Task } from "@/types/task";

interface TriageViewProps {
	/** Optional: Show only specific tasks */
	tasks?: Task[];
}

export function TriageView({ tasks: providedTasks }: TriageViewProps) {
	const { tasks: allTasks, moveToStatus, deleteTask } = useTasks();
	const [currentIndex, setCurrentIndex] = useState(0);
	const [isScheduleOpen, setIsScheduleOpen] = useState(false);

	// Use provided tasks or filter inbox tasks from all tasks
	const inboxTasks =
		providedTasks ||
		allTasks.filter((task) => task.status === "inbox" && !task.completed);

	const currentTask = inboxTasks[currentIndex];
	const totalTasks = inboxTasks.length;

	// Handle triage actions
	const handleToday = async () => {
		if (!currentTask) return;
		await moveToStatus(currentTask.id, "today");
		moveToNextTask();
	};

	const handleSchedule = async (date: Date | undefined) => {
		if (!currentTask || !date) return;
		await moveToStatus(currentTask.id, "upcoming", date);
		setIsScheduleOpen(false);
		moveToNextTask();
	};

	const handleAnytime = async () => {
		if (!currentTask) return;
		await moveToStatus(currentTask.id, "anytime");
		moveToNextTask();
	};

	const handleSomeday = async () => {
		if (!currentTask) return;
		await moveToStatus(currentTask.id, "someday");
		moveToNextTask();
	};

	const handleDelete = async () => {
		if (!currentTask) return;
		await deleteTask(currentTask.id);
		// Don't increment index since tasks array will shrink
		if (currentIndex >= inboxTasks.length - 1) {
			setCurrentIndex(Math.max(0, inboxTasks.length - 2));
		}
	};

	const moveToNextTask = () => {
		// Move to next task, or stay at last index if we're done
		if (currentIndex < totalTasks - 1) {
			setCurrentIndex(currentIndex + 1);
		} else {
			setCurrentIndex(Math.max(0, totalTasks - 2));
		}
	};

	// Empty state
	if (totalTasks === 0) {
		return (
			<div className="flex flex-col items-center justify-center min-h-[400px] text-muted-foreground">
				<div className="text-6xl mb-4">📥</div>
				<h3 className="text-lg font-semibold mb-2">Inbox Zero!</h3>
				<p className="text-sm">No tasks to triage right now.</p>
			</div>
		);
	}

	return (
		<div className="flex flex-col items-center justify-center min-h-[600px] max-w-2xl mx-auto p-4">
			{/* Progress indicator */}
			<div className="mb-6 text-sm text-muted-foreground font-medium">
				{currentIndex + 1} of {totalTasks}
			</div>

			{/* Task card */}
			<Card className="w-full shadow-lg">
				<CardHeader>
					<CardTitle className="text-xl">{currentTask.title}</CardTitle>
				</CardHeader>
				<CardContent className="space-y-6">
					{/* Task description */}
					{currentTask.description && (
						<p className="text-sm text-muted-foreground whitespace-pre-wrap">
							{currentTask.description}
						</p>
					)}

					{/* Task metadata */}
					<div className="flex items-center gap-4 text-xs text-muted-foreground">
						{currentTask.dueDate && (
							<span
								className={cn(
									"flex items-center gap-1",
									new Date(currentTask.dueDate) < new Date() &&
										"text-red-500/70",
								)}
							>
								Due: {format(currentTask.dueDate, "MMM d, yyyy")}
							</span>
						)}

						{Array.isArray(currentTask.tags) && currentTask.tags.length > 0 && (
							<div className="flex gap-2">
								{currentTask.tags.map((tag) => (
									<span key={tag} className="text-primary/70">
										#{tag}
									</span>
								))}
							</div>
						)}

						{currentTask.agentActionable && (
							<span className="ml-auto text-primary/70 font-medium">AGENT</span>
						)}
					</div>

					{/* Action buttons */}
					<div className="grid grid-cols-2 gap-3 pt-4">
						<Button
							onClick={handleToday}
							variant="default"
							className="w-full"
							size="lg"
						>
							Today
						</Button>

						<Popover open={isScheduleOpen} onOpenChange={setIsScheduleOpen}>
							<PopoverTrigger asChild>
								<Button variant="outline" className="w-full" size="lg">
									<CalendarIcon />
									Schedule
								</Button>
							</PopoverTrigger>
							<PopoverContent className="w-auto p-0" align="center">
								<Calendar
									mode="single"
									selected={currentTask.scheduledAt}
									onSelect={handleSchedule}
									disabled={(date) => date < new Date()}
									initialFocus
								/>
							</PopoverContent>
						</Popover>

						<Button
							onClick={handleAnytime}
							variant="outline"
							className="w-full"
							size="lg"
						>
							Anytime
						</Button>

						<Button
							onClick={handleSomeday}
							variant="outline"
							className="w-full"
							size="lg"
						>
							Someday
						</Button>

						<Button
							onClick={handleDelete}
							variant="destructive"
							className="w-full col-span-2"
							size="lg"
						>
							<Trash2 />
							Delete
						</Button>
					</div>
				</CardContent>
			</Card>

			{/* Navigation hint */}
			{totalTasks > 1 && (
				<div className="mt-4 text-xs text-muted-foreground">
					Completing an action will move to the next task
				</div>
			)}
		</div>
	);
}
