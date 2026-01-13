/**
 * Mock habit and entry data
 */

import { format, subDays } from "date-fns";
import type { Habit, HabitEntry } from "../types/habit";

export const mockHabits: Habit[] = [
	{
		id: "habit-1",
		name: "Morning Meditation",
		type: "boolean",
		createdAt: new Date("2025-12-15T08:00:00Z"),
		archived: false,
	},
	{
		id: "habit-2",
		name: "Exercise",
		type: "quantity",
		target: 30,
		unit: "minutes",
		createdAt: new Date("2025-12-15T08:00:00Z"),
		archived: false,
	},
	{
		id: "habit-3",
		name: "Reading",
		type: "quantity",
		target: 20,
		unit: "pages",
		createdAt: new Date("2025-12-20T08:00:00Z"),
		archived: false,
	},
	{
		id: "habit-4",
		name: "Drink Water",
		type: "quantity",
		target: 8,
		unit: "glasses",
		createdAt: new Date("2025-12-18T08:00:00Z"),
		archived: false,
	},
	{
		id: "habit-5",
		name: "Journal",
		type: "boolean",
		createdAt: new Date("2026-01-01T08:00:00Z"),
		archived: false,
	},
];

// Generate 30 days of entries for each habit
const today = new Date("2026-01-13T12:00:00Z");
const generateEntries = (): HabitEntry[] => {
	const entries: HabitEntry[] = [];
	let entryId = 1;

	for (let day = 0; day < 30; day++) {
		const date = format(subDays(today, day), "yyyy-MM-dd");
		const dayOfWeek = subDays(today, day).getDay();
		const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

		// Morning Meditation (habit-1) - boolean, 85% completion rate
		if (Math.random() > 0.15) {
			entries.push({
				id: `entry-${entryId++}`,
				habitId: "habit-1",
				date,
				completed: true,
				notes: day === 0 ? "Felt very focused today" : undefined,
			});
		} else {
			entries.push({
				id: `entry-${entryId++}`,
				habitId: "habit-1",
				date,
				completed: false,
			});
		}

		// Exercise (habit-2) - quantity, varies 15-60 minutes, higher on weekends
		const exerciseMinutes = isWeekend
			? Math.floor(Math.random() * 45) + 20 // 20-65 minutes
			: Math.random() > 0.3
				? Math.floor(Math.random() * 30) + 15 // 15-45 minutes
				: 0;

		if (exerciseMinutes > 0) {
			entries.push({
				id: `entry-${entryId++}`,
				habitId: "habit-2",
				date,
				completed: exerciseMinutes,
				notes: exerciseMinutes >= 45 ? "Long run today!" : undefined,
			});
		}

		// Reading (habit-3) - quantity, 0-40 pages, created on Dec 20
		if (day <= 24) {
			// Only last 24 days
			const pages =
				Math.random() > 0.2 ? Math.floor(Math.random() * 35) + 5 : 0;
			if (pages > 0) {
				entries.push({
					id: `entry-${entryId++}`,
					habitId: "habit-3",
					date,
					completed: pages,
					notes: day === 5 ? "Finished Chapter 7" : undefined,
				});
			}
		}

		// Drink Water (habit-4) - quantity, 4-10 glasses, created on Dec 18
		if (day <= 26) {
			// Only last 26 days
			const glasses = Math.floor(Math.random() * 7) + 4; // 4-10 glasses
			entries.push({
				id: `entry-${entryId++}`,
				habitId: "habit-4",
				date,
				completed: glasses,
			});
		}

		// Journal (habit-5) - boolean, 60% completion, created on Jan 1
		if (day <= 12) {
			// Only last 12 days
			if (Math.random() > 0.4) {
				entries.push({
					id: `entry-${entryId++}`,
					habitId: "habit-5",
					date,
					completed: true,
					notes: day === 1 ? "Reflected on goals for the year" : undefined,
				});
			} else {
				entries.push({
					id: `entry-${entryId++}`,
					habitId: "habit-5",
					date,
					completed: false,
				});
			}
		}
	}

	return entries;
};

export const mockHabitEntries: HabitEntry[] = generateEntries();
