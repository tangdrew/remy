/**
 * Habit tracking data hook - uses Zero for real-time sync
 */

import { useCallback, useMemo } from "react";
import { mutators, queries, useQuery, useZero } from "../store/zero";
import type { Habit, HabitEntry, HabitEntryStatus, HabitType } from "../types/habit";

/**
 * Generate a random ID for habits
 * Uses crypto.randomUUID() with habit_ prefix
 */
function generateHabitId(): string {
	// Use crypto.randomUUID() and take first 12 chars after removing dashes
	const uuid = crypto.randomUUID().replace(/-/g, "");
	return `habit_${uuid.slice(0, 12)}`;
}

interface CreateHabitInput {
	name: string;
	type: HabitType;
	target?: number;
	unit?: string;
	goalId?: string;
}

interface LogEntryInput {
	habitId: string;
	date: string; // YYYY-MM-DD
	completed: boolean | number;
	notes?: string;
	status?: HabitEntryStatus;
}

interface UseHabitsReturn {
	habits: Habit[];
	entries: HabitEntry[];
	createHabit: (input: CreateHabitInput) => Habit;
	updateHabit: (
		habitId: string,
		updates: Partial<Omit<Habit, "id" | "createdAt">>,
	) => void;
	deleteHabit: (habitId: string) => void;
	archiveHabit: (habitId: string) => void;
	logEntry: (input: LogEntryInput) => HabitEntry;
	updateEntry: (
		entryId: string,
		completed: boolean | number,
		notes?: string,
	) => void;
	deleteEntry: (entryId: string) => void;
	getHabitEntries: (
		habitId: string,
		startDate?: string,
		endDate?: string,
	) => HabitEntry[];
	getEntryForDate: (habitId: string, date: string) => HabitEntry | undefined;
}

/**
 * Convert Zero habit row to app Habit type
 * Maps from core types (trackingType, frequency) to app types (type, target, unit)
 */
function convertZeroHabitToApp(row: any): Habit {
	// Determine app type from tracking_type
	const type: HabitType =
		row.tracking_type === "numeric" ? "quantity" : "boolean";

	return {
		id: row.id,
		name: row.name,
		type,
		target: row.target_value ?? undefined,
		unit: row.unit ?? undefined,
		goalId: row.goal_id ?? undefined,
		createdAt: row.created_at ? new Date(row.created_at) : new Date(),
		archived: !row.enabled,
	};
}

/**
 * Convert Zero habit entry row to app HabitEntry type
 * Maps from separated completed/value fields to single completed field
 */
function convertZeroEntryToApp(row: any, habitType: HabitType): HabitEntry {
	// For quantity habits, use value; for boolean habits, use completed flag
	const completed =
		habitType === "quantity" ? (row.value ?? 0) : (row.completed ?? false);

	return {
		id: row.id,
		habitId: row.habit_id,
		date: row.date,
		completed,
		notes: row.notes ?? undefined,
		status: row.status ?? undefined,
	};
}

/**
 * Generate deterministic habit entry ID from habitId and date
 * This ensures one entry per habit per date
 */
function generateEntryId(habitId: string, date: string): string {
	return `entry_${habitId}_${date}`.replace(/-/g, "");
}

export function useHabits(): UseHabitsReturn {
	const zero = useZero();
	const [habitsRows] = useQuery(queries.habits.all());
	const [entriesRows] = useQuery(queries.habitEntries.all());

	// Convert Zero rows to app types
	const habits = useMemo(() => {
		return habitsRows.map(convertZeroHabitToApp);
	}, [habitsRows]);

	// Build habit type lookup for entry conversion
	const habitTypeMap = useMemo(() => {
		const map = new Map<string, HabitType>();
		habitsRows.forEach((row) => {
			const type: HabitType =
				row.tracking_type === "numeric" ? "quantity" : "boolean";
			map.set(row.id, type);
		});
		return map;
	}, [habitsRows]);

	// Convert all entries to app types
	const entries = useMemo(() => {
		return entriesRows.map((row) => {
			const habitType = habitTypeMap.get(row.habit_id) ?? "boolean";
			return convertZeroEntryToApp(row, habitType);
		});
	}, [entriesRows, habitTypeMap]);

	const createHabit = useCallback(
		(input: CreateHabitInput): Habit => {
			const id = generateHabitId();
			const timestamp = Date.now();

			// Map app type to core tracking type and frequency
			const trackingType = input.type === "quantity" ? "numeric" : "boolean";

			zero.mutate(
				mutators.habits.create({
					id,
					name: input.name,
					frequency_type: "daily", // Default to daily
					tracking_type: trackingType,
					target_value: input.target,
					unit: input.unit,
					enabled: true,
					goal_id: input.goalId,
					timestamp,
				}),
			);

			// Return optimistic result
			return {
				id,
				name: input.name,
				type: input.type,
				target: input.target,
				unit: input.unit,
				goalId: input.goalId,
				createdAt: new Date(timestamp),
				archived: false,
			};
		},
		[zero],
	);

	const updateHabit = useCallback(
		(habitId: string, updates: Partial<Omit<Habit, "id" | "createdAt">>) => {
			const timestamp = Date.now();

			// Map updates from app types to core types
			const coreUpdates: any = {
				id: habitId,
				timestamp,
			};

			if (updates.name !== undefined) coreUpdates.name = updates.name;
			if (updates.type !== undefined) {
				coreUpdates.tracking_type =
					updates.type === "quantity" ? "numeric" : "boolean";
			}
			if (updates.target !== undefined)
				coreUpdates.target_value = updates.target;
			if (updates.unit !== undefined) coreUpdates.unit = updates.unit;
			if (updates.archived !== undefined)
				coreUpdates.enabled = !updates.archived;
			if (updates.goalId !== undefined) coreUpdates.goal_id = updates.goalId;

			zero.mutate(mutators.habits.update(coreUpdates));
		},
		[zero],
	);

	const deleteHabit = useCallback(
		(habitId: string) => {
			zero.mutate(mutators.habits.delete({ id: habitId }));
		},
		[zero],
	);

	const archiveHabit = useCallback(
		(habitId: string) => {
			zero.mutate(
				mutators.habits.update({
					id: habitId,
					enabled: false,
					timestamp: Date.now(),
				}),
			);
		},
		[zero],
	);

	const logEntry = useCallback(
		(input: LogEntryInput): HabitEntry => {
			const id = generateEntryId(input.habitId, input.date);
			const timestamp = Date.now();

			// Map completed field to core fields
			const isBoolean = typeof input.completed === "boolean";
			const completed: boolean = isBoolean
				? (input.completed as boolean)
				: (input.completed as number) > 0;
			const value = isBoolean ? undefined : (input.completed as number);

			zero.mutate(
				mutators.habitEntries.upsert({
					id,
					habit_id: input.habitId,
					date: input.date,
					completed,
					value,
					notes: input.notes,
					status: input.status ?? undefined,
					timestamp,
				}),
			);

			// Return optimistic result
			return {
				id,
				habitId: input.habitId,
				date: input.date,
				completed: input.completed,
				notes: input.notes,
				status: input.status,
			};
		},
		[zero],
	);

	const updateEntry = useCallback(
		(entryId: string, completed: boolean | number, notes?: string) => {
			// Determine type from completed value
			const isBoolean = typeof completed === "boolean";

			zero.mutate(
				mutators.habitEntries.update({
					id: entryId,
					completed: isBoolean ? completed : completed > 0,
					value: isBoolean ? undefined : (completed as number),
					notes,
				}),
			);
		},
		[zero],
	);

	const deleteEntry = useCallback(
		(entryId: string) => {
			zero.mutate(mutators.habitEntries.delete({ id: entryId }));
		},
		[zero],
	);

	const getHabitEntries = useCallback(
		(habitId: string, startDate?: string, endDate?: string): HabitEntry[] => {
			let filtered = entries.filter((entry) => entry.habitId === habitId);

			if (startDate) {
				filtered = filtered.filter((entry) => entry.date >= startDate);
			}

			if (endDate) {
				filtered = filtered.filter((entry) => entry.date <= endDate);
			}

			return filtered.sort((a, b) => b.date.localeCompare(a.date));
		},
		[entries],
	);

	const getEntryForDate = useCallback(
		(habitId: string, date: string): HabitEntry | undefined => {
			return entries.find(
				(entry) => entry.habitId === habitId && entry.date === date,
			);
		},
		[entries],
	);

	return {
		habits,
		entries,
		createHabit,
		updateHabit,
		deleteHabit,
		archiveHabit,
		logEntry,
		updateEntry,
		deleteEntry,
		getHabitEntries,
		getEntryForDate,
	};
}
