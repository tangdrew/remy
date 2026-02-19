/**
 * Habit tracking types
 */

export type HabitType = "boolean" | "quantity";

export type HabitEntryStatus = "done" | "skip" | null;

export interface Habit {
	id: string;
	name: string;
	type: HabitType;
	target?: number; // for quantity type
	unit?: string; // e.g., 'minutes', 'miles', 'pages'
	goalId?: string;
	createdAt: Date;
	archived: boolean;
}

export interface HabitEntry {
	id: string;
	habitId: string;
	date: string; // YYYY-MM-DD format
	completed: boolean | number; // boolean for boolean habits, number for quantity
	notes?: string;
	status?: HabitEntryStatus;
}
