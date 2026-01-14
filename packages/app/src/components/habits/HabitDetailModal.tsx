/**
 * HabitDetailModal - Detailed view of a habit with stats and calendar
 */

import { addMonths, format, subMonths } from "date-fns";
import { useState } from "react";
import {
	calculateStreak,
	getCompletionRate,
	getLongestStreak,
} from "../../lib/streak-utils";
import type { Habit, HabitEntry } from "../../types/habit";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { HabitCalendar } from "./HabitCalendar";

interface HabitDetailModalProps {
	habit: Habit | null;
	entries: HabitEntry[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onLogEntry?: (habitId: string, date: string, completed: boolean) => void;
}

export function HabitDetailModal({
	habit,
	entries,
	open,
	onOpenChange,
	onLogEntry,
}: HabitDetailModalProps) {
	const [currentMonth, setCurrentMonth] = useState(new Date());

	if (!habit) return null;

	const habitEntries = entries.filter((e) => e.habitId === habit.id);
	const currentStreak = calculateStreak(habitEntries);
	const longestStreak = getLongestStreak(habitEntries);
	const completionRate30 = getCompletionRate(habitEntries, 30);
	const completionRate7 = getCompletionRate(habitEntries, 7);

	const totalEntries = habitEntries.length;
	const completedEntries = habitEntries.filter((e) => {
		return typeof e.completed === "boolean" ? e.completed : e.completed > 0;
	}).length;

	const handlePreviousMonth = () => {
		setCurrentMonth((prev) => subMonths(prev, 1));
	};

	const handleNextMonth = () => {
		setCurrentMonth((prev) => addMonths(prev, 1));
	};

	const handleToday = () => {
		setCurrentMonth(new Date());
	};

	const handleDayClick = (date: Date, currentlyCompleted: boolean) => {
		if (!onLogEntry) return;
		const dateStr = format(date, "yyyy-MM-dd");
		// Toggle the completion status
		onLogEntry(habit.id, dateStr, !currentlyCompleted);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle className="flex items-center justify-between">
						<span>{habit.name}</span>
						<Badge variant="secondary">
							{habit.type === "boolean" ? "Yes/No" : "Quantity"}
						</Badge>
					</DialogTitle>
				</DialogHeader>

				<div className="space-y-6">
					{/* Statistics */}
					<div className="grid grid-cols-2 md:grid-cols-4 gap-4">
						<div className="bg-muted rounded-lg p-4 text-center">
							<div className="text-2xl font-bold flex items-center justify-center gap-1">
								🔥 {currentStreak}
							</div>
							<div className="text-sm text-muted-foreground mt-1">
								Current Streak
							</div>
						</div>

						<div className="bg-muted rounded-lg p-4 text-center">
							<div className="text-2xl font-bold">{longestStreak}</div>
							<div className="text-sm text-muted-foreground mt-1">
								Longest Streak
							</div>
						</div>

						<div className="bg-muted rounded-lg p-4 text-center">
							<div className="text-2xl font-bold">{completionRate7}%</div>
							<div className="text-sm text-muted-foreground mt-1">
								7 Day Rate
							</div>
						</div>

						<div className="bg-muted rounded-lg p-4 text-center">
							<div className="text-2xl font-bold">{completionRate30}%</div>
							<div className="text-sm text-muted-foreground mt-1">
								30 Day Rate
							</div>
						</div>
					</div>

					{/* Additional Stats */}
					<div className="flex justify-center gap-6 text-sm text-muted-foreground">
						<div>
							<span className="font-semibold">{completedEntries}</span>{" "}
							completed
						</div>
						<div>
							<span className="font-semibold">{totalEntries}</span> total
							entries
						</div>
						{habit.type === "quantity" && habit.target && (
							<div>
								Target: <span className="font-semibold">{habit.target}</span>{" "}
								{habit.unit}
							</div>
						)}
					</div>

					{/* Calendar Navigation */}
					<div className="space-y-4">
						<div className="flex items-center justify-between">
							<h3 className="text-lg font-semibold">
								{format(currentMonth, "MMMM yyyy")}
							</h3>
							<div className="flex gap-2">
								<Button
									variant="outline"
									size="sm"
									onClick={handlePreviousMonth}
								>
									Previous
								</Button>
								<Button variant="outline" size="sm" onClick={handleToday}>
									Today
								</Button>
								<Button variant="outline" size="sm" onClick={handleNextMonth}>
									Next
								</Button>
							</div>
						</div>

						{/* Calendar */}
						<HabitCalendar
							entries={habitEntries}
							month={currentMonth}
							onDayClick={onLogEntry ? handleDayClick : undefined}
						/>
					</div>

					{/* Habit Details */}
					<div className="text-sm text-muted-foreground">
						<p>
							Created on {format(new Date(habit.createdAt), "MMMM d, yyyy")}
						</p>
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
