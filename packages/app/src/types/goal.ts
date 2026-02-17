/**
 * Goal tracking types
 */

export type GoalCategory =
	| "health"
	| "relationships"
	| "career"
	| "finances"
	| "personal"
	| "learning";

export interface Goal {
	id: string;
	name: string;
	description?: string;
	identityStatement?: string;
	category?: GoalCategory;
	outcomeMetric?: string;
	outcomeTarget?: number;
	outcomeUnit?: string;
	targetDate?: Date;
	color?: string;
	icon?: string;
	sortOrder?: string;
	archived: boolean;
	createdAt: Date;
	updatedAt: Date;
}

export interface GoalCheckIn {
	id: string;
	goalId: string;
	date: string; // YYYY-MM-DD
	value: number;
	notes?: string;
	source?: string;
	createdAt: Date;
}

export interface GoalProgress {
	goalId: string;
	overallPercentage: number;
	habits: HabitProgress[];
	latestCheckIn?: GoalCheckIn;
}

export interface HabitProgress {
	habitId: string;
	habitName: string;
	completed: number;
	target: number;
	percentage: number;
}
