/**
 * TriageView - Card-based inbox processing interface
 * Process inbox tasks one at a time with quick triage actions
 */

import { format } from "date-fns";
import {
	Calendar as CalendarIcon,
	ChevronLeft,
	ChevronRight,
	SkipForward,
	Trash2,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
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
	const [skippedIds, setSkippedIds] = useState<Set<string>>(new Set());

	// Use provided tasks or filter inbox tasks from all tasks
	const allInboxTasks = useMemo(
		() =>
			providedTasks ||
			allTasks.filter((task) => task.status === "inbox" && !task.completed),
		[providedTasks, allTasks],
	);

	// Separate skipped and unskipped tasks
	const { unskippedTasks, skippedTasks } = useMemo(() => {
		const unskipped: Task[] = [];
		const skipped: Task[] = [];
		for (const task of allInboxTasks) {
			if (skippedIds.has(task.id)) {
				skipped.push(task);
			} else {
				unskipped.push(task);
			}
		}
		return { unskippedTasks: unskipped, skippedTasks: skipped };
	}, [allInboxTasks, skippedIds]);

	// Show unskipped first, then skipped
	const inboxTasks = useMemo(
		() => [...unskippedTasks, ...skippedTasks],
		[unskippedTasks, skippedTasks],
	);

	const currentTask = inboxTasks[currentIndex];
	const totalTasks = inboxTasks.length;
	const isCurrentSkipped = currentTask && skippedIds.has(currentTask.id);

	// Ensure index is valid when tasks change
	const safeIndex = Math.min(currentIndex, Math.max(0, totalTasks - 1));
	if (safeIndex !== currentIndex && totalTasks > 0) {
		setCurrentIndex(safeIndex);
	}

	// Navigation helpers
	const moveToNextTask = useCallback(() => {
		if (currentIndex < totalTasks - 1) {
			setCurrentIndex(currentIndex + 1);
		} else if (unskippedTasks.length === 0 && skippedTasks.length > 0) {
			// All done with unskipped, loop back to skipped
			setCurrentIndex(0);
		}
	}, [currentIndex, totalTasks, unskippedTasks.length, skippedTasks.length]);

	const moveToPrevTask = useCallback(() => {
		if (currentIndex > 0) {
			setCurrentIndex(currentIndex - 1);
		}
	}, [currentIndex]);

	// Handle triage actions
	const handleToday = async () => {
		if (!currentTask) return;
		setSkippedIds((prev) => {
			const next = new Set(prev);
			next.delete(currentTask.id);
			return next;
		});
		await moveToStatus(currentTask.id, "today");
		moveToNextTask();
	};

	const handleSchedule = async (date: Date | undefined) => {
		if (!currentTask || !date) return;
		setSkippedIds((prev) => {
			const next = new Set(prev);
			next.delete(currentTask.id);
			return next;
		});
		await moveToStatus(currentTask.id, "upcoming", date);
		setIsScheduleOpen(false);
		moveToNextTask();
	};

	const handleAnytime = async () => {
		if (!currentTask) return;
		setSkippedIds((prev) => {
			const next = new Set(prev);
			next.delete(currentTask.id);
			return next;
		});
		await moveToStatus(currentTask.id, "anytime");
		moveToNextTask();
	};

	const handleSomeday = async () => {
		if (!currentTask) return;
		setSkippedIds((prev) => {
			const next = new Set(prev);
			next.delete(currentTask.id);
			return next;
		});
		await moveToStatus(currentTask.id, "someday");
		moveToNextTask();
	};

	const handleDelete = async () => {
		if (!currentTask) return;
		setSkippedIds((prev) => {
			const next = new Set(prev);
			next.delete(currentTask.id);
			return next;
		});
		await deleteTask(currentTask.id);
		// Don't increment index since tasks array will shrink
		if (currentIndex >= inboxTasks.length - 1) {
			setCurrentIndex(Math.max(0, inboxTasks.length - 2));
		}
	};

	const handleSkip = useCallback(() => {
		if (!currentTask) return;
		setSkippedIds((prev) => new Set(prev).add(currentTask.id));
		// Move to next unskipped task, or loop
		if (currentIndex < unskippedTasks.length - 1) {
			// More unskipped tasks ahead
			setCurrentIndex(currentIndex + 1);
		} else {
			// No more unskipped, stay at position (skipped task will move to end)
			setCurrentIndex(Math.min(currentIndex, unskippedTasks.length - 1));
		}
	}, [currentTask, currentIndex, unskippedTasks.length]);

	const handleUnskip = useCallback(() => {
		if (!currentTask) return;
		setSkippedIds((prev) => {
			const next = new Set(prev);
			next.delete(currentTask.id);
			return next;
		});
	}, [currentTask]);

	// Empty state - check both totalTasks and currentTask to handle race conditions
	if (totalTasks === 0 || !currentTask) {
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
			{/* Progress indicator with navigation */}
			<div className="mb-6 flex items-center gap-4">
				<Button
					variant="ghost"
					size="icon"
					onClick={moveToPrevTask}
					disabled={currentIndex === 0}
					className="h-8 w-8"
				>
					<ChevronLeft className="h-4 w-4" />
				</Button>
				<div className="text-sm text-muted-foreground font-medium min-w-[80px] text-center">
					{currentIndex + 1} of {totalTasks}
					{skippedTasks.length > 0 && (
						<span className="text-xs block text-muted-foreground/60">
							({skippedTasks.length} skipped)
						</span>
					)}
				</div>
				<Button
					variant="ghost"
					size="icon"
					onClick={moveToNextTask}
					disabled={currentIndex >= totalTasks - 1}
					className="h-8 w-8"
				>
					<ChevronRight className="h-4 w-4" />
				</Button>
			</div>

			{/* Task card */}
			<Card
				className={cn(
					"w-full shadow-lg transition-opacity",
					isCurrentSkipped && "opacity-60 border-dashed",
				)}
			>
				<CardHeader>
					<div className="flex items-center justify-between">
						<CardTitle className="text-xl">{currentTask.title}</CardTitle>
						{isCurrentSkipped && (
							<span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded">
								Skipped
							</span>
						)}
					</div>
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
							className="w-full"
							size="lg"
						>
							<Trash2 className="h-4 w-4" />
							Delete
						</Button>

						{/* Skip/Unskip button */}
						{isCurrentSkipped ? (
							<Button
								onClick={handleUnskip}
								variant="secondary"
								className="w-full"
								size="lg"
							>
								Unskip
							</Button>
						) : (
							<Button
								onClick={handleSkip}
								variant="ghost"
								className="w-full"
								size="lg"
							>
								<SkipForward className="h-4 w-4" />
								Skip for now
							</Button>
						)}
					</div>
				</CardContent>
			</Card>

			{/* Navigation hint */}
			<div className="mt-4 text-xs text-muted-foreground text-center max-w-md">
				{unskippedTasks.length === 0 && skippedTasks.length > 0 ? (
					<span>
						All tasks skipped. Review skipped tasks or add new ones to your
						inbox.
					</span>
				) : (
					<span>
						Use Skip to come back to a task later. Skipped tasks appear at the
						end.
					</span>
				)}
			</div>
		</div>
	);
}
