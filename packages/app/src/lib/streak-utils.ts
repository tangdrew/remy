/**
 * Utilities for calculating habit streaks and statistics
 */

import {
	differenceInDays,
	format,
	parseISO,
	startOfDay,
	subDays,
} from "date-fns";
import type { HabitEntry } from "../types/habit";

/**
 * Calculate the current streak - consecutive days ending today
 * For boolean habits: counts days with completed=true
 * For quantity habits: counts days with completed > 0
 */
export function calculateStreak(entries: HabitEntry[]): number {
	if (entries.length === 0) return 0;

	const today = format(startOfDay(new Date()), "yyyy-MM-dd");
	const sortedEntries = [...entries].sort((a, b) =>
		b.date.localeCompare(a.date),
	);

	let streak = 0;
	let checkDate = today;

	for (let i = 0; i < 365; i++) {
		const entry = sortedEntries.find((e) => e.date === checkDate);

		if (!entry) {
			// No entry for this date
			if (i === 0) {
				// Check yesterday if no entry for today
				checkDate = format(subDays(new Date(), 1), "yyyy-MM-dd");
				continue;
			}
			break;
		}

		// Check if entry is completed
		const isCompleted =
			typeof entry.completed === "boolean"
				? entry.completed
				: entry.completed > 0;

		if (!isCompleted) break;

		streak++;
		// Use parseISO to avoid timezone issues with new Date() parsing ISO strings
		checkDate = format(subDays(parseISO(checkDate), 1), "yyyy-MM-dd");
	}

	return streak;
}

/**
 * Calculate the longest streak ever achieved
 */
export function getLongestStreak(entries: HabitEntry[]): number {
	if (entries.length === 0) return 0;

	const sortedEntries = [...entries].sort((a, b) =>
		a.date.localeCompare(b.date),
	);

	let maxStreak = 0;
	let currentStreak = 0;
	let lastDate: string | null = null;

	for (const entry of sortedEntries) {
		const isCompleted =
			typeof entry.completed === "boolean"
				? entry.completed
				: entry.completed > 0;

		if (!isCompleted) {
			currentStreak = 0;
			lastDate = null;
			continue;
		}

		if (lastDate === null) {
			currentStreak = 1;
		} else {
			// Use parseISO to avoid timezone issues with new Date() parsing ISO strings
			const daysDiff = differenceInDays(
				parseISO(entry.date),
				parseISO(lastDate),
			);

			if (daysDiff === 1) {
				currentStreak++;
			} else {
				currentStreak = 1;
			}
		}

		maxStreak = Math.max(maxStreak, currentStreak);
		lastDate = entry.date;
	}

	return maxStreak;
}

/**
 * Calculate completion rate as a percentage over the last N days
 */
export function getCompletionRate(entries: HabitEntry[], days: number): number {
	if (days <= 0) return 0;

	const startDate = format(subDays(new Date(), days - 1), "yyyy-MM-dd");
	const recentEntries = entries.filter((e) => e.date >= startDate);

	if (recentEntries.length === 0) return 0;

	const completedCount = recentEntries.filter((e) => {
		return typeof e.completed === "boolean" ? e.completed : e.completed > 0;
	}).length;

	return Math.round((completedCount / days) * 100);
}
