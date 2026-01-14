/**
 * Dashboard widget showing today's habit completion progress
 */

import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import {
	Card,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useHabits } from "@/hooks/use-habits";

export function HabitsProgress() {
	const { habits, getEntryForDate } = useHabits();

	// Get today's date in YYYY-MM-DD format
	const today = format(new Date(), "yyyy-MM-dd");

	// Filter to active (non-archived) habits
	const activeHabits = habits.filter((habit) => !habit.archived);

	// Calculate completion for today
	const completedCount = activeHabits.filter((habit) => {
		const entry = getEntryForDate(habit.id, today);
		if (!entry) return false;

		// For boolean habits, check if completed is true
		if (habit.type === "boolean") {
			return entry.completed === true;
		}

		// For quantity habits, check if completed value meets or exceeds target
		if (habit.type === "quantity" && habit.target !== undefined) {
			return (
				typeof entry.completed === "number" && entry.completed >= habit.target
			);
		}

		// If quantity habit has no target, consider any value > 0 as complete
		return typeof entry.completed === "number" && entry.completed > 0;
	}).length;

	const totalHabits = activeHabits.length;
	const completionPercentage =
		totalHabits > 0 ? Math.round((completedCount / totalHabits) * 100) : 0;

	// Empty state
	if (totalHabits === 0) {
		return (
			<Card>
				<CardHeader>
					<CardTitle>Today's Habits</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="text-muted-foreground text-center py-8">
						<p className="mb-2">No habits yet!</p>
						<p className="text-sm">
							Start building better habits to track your progress.
						</p>
					</div>
				</CardContent>
				<CardFooter>
					<Link
						to="/habits"
						className="text-primary hover:text-primary/80 text-sm font-medium transition-colors"
					>
						Create your first habit →
					</Link>
				</CardFooter>
			</Card>
		);
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>Today's Habits</CardTitle>
			</CardHeader>
			<CardContent className="space-y-4">
				<div className="space-y-2">
					<div className="flex justify-between text-sm">
						<span className="text-muted-foreground">
							{completedCount} of {totalHabits} completed
						</span>
						<span className="font-medium">{completionPercentage}%</span>
					</div>
					<Progress value={completionPercentage} className="h-2" />
				</div>
			</CardContent>
			<CardFooter>
				<Link
					to="/habits"
					className="text-primary hover:text-primary/80 text-sm font-medium transition-colors"
				>
					View all →
				</Link>
			</CardFooter>
		</Card>
	);
}
