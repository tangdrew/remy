/**
 * Goal progress calculation utilities
 */

import { differenceInDays, parseISO } from "date-fns";
import type { GoalCheckIn, GoalProgress, HabitProgress } from "../types/goal";
import type { Habit, HabitEntry } from "../types/habit";

/**
 * Calculate how many completions a habit should have in a date range
 * based on its frequency type.
 */
export function calculateTargetForPeriod(
	frequencyType: string,
	periodStart: string,
	periodEnd: string,
): number {
	const days =
		differenceInDays(parseISO(periodEnd), parseISO(periodStart)) + 1;

	switch (frequencyType) {
		case "daily":
			return days;
		case "weekly":
			return Math.ceil(days / 7);
		case "monthly":
			return Math.ceil(days / 30);
		default:
			return days;
	}
}

/**
 * Calculate goal progress from linked habits and their entries
 */
export function calculateGoalProgress(
	goalId: string,
	habits: Habit[],
	entries: HabitEntry[],
	periodStart: string,
	periodEnd: string,
	latestCheckIn?: GoalCheckIn,
): GoalProgress {
	const linkedHabits = habits.filter((h) => h.goalId === goalId && !h.archived);

	if (linkedHabits.length === 0) {
		return {
			goalId,
			overallPercentage: 0,
			habits: [],
			latestCheckIn,
		};
	}

	const habitProgresses: HabitProgress[] = linkedHabits.map((habit) => {
		const habitEntries = entries.filter(
			(e) =>
				e.habitId === habit.id && e.date >= periodStart && e.date <= periodEnd,
		);

		// Count completed entries
		const completedCount = habitEntries.filter((e) => {
			if (typeof e.completed === "boolean") return e.completed;
			return e.completed > 0;
		}).length;

		// Calculate target for period based on frequency
		// We need to get frequency_type from the raw habit data
		// Since we only have the app Habit type, use "daily" as default
		const target = calculateTargetForPeriod(
			"daily", // habits are daily by default in this app
			periodStart,
			periodEnd,
		);

		const percentage =
			target > 0 ? Math.min(Math.round((completedCount / target) * 100), 100) : 0;

		return {
			habitId: habit.id,
			habitName: habit.name,
			completed: completedCount,
			target,
			percentage,
		};
	});

	// Overall percentage is the average of all habit percentages
	const overallPercentage =
		habitProgresses.length > 0
			? Math.round(
					habitProgresses.reduce((sum, h) => sum + h.percentage, 0) /
						habitProgresses.length,
				)
			: 0;

	return {
		goalId,
		overallPercentage,
		habits: habitProgresses,
		latestCheckIn,
	};
}

/**
 * Get goal status based on progress
 */
export function getGoalStatus(
	progress: GoalProgress,
): "on-track" | "at-risk" | "off-track" | "completed" {
	if (progress.overallPercentage >= 100) return "completed";
	if (progress.overallPercentage >= 70) return "on-track";
	if (progress.overallPercentage >= 40) return "at-risk";
	return "off-track";
}
