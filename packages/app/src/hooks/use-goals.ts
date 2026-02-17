/**
 * Goal tracking data hook - uses Zero for real-time sync
 */

import { useCallback, useMemo } from "react";
import { mutators, queries, useQuery, useZero } from "../store/zero";
import type {
	Goal,
	GoalCategory,
	GoalCheckIn,
} from "../types/goal";

/**
 * Generate a random ID for goals
 */
function generateGoalId(): string {
	const uuid = crypto.randomUUID().replace(/-/g, "");
	return `goal_${uuid.slice(0, 12)}`;
}

/**
 * Generate deterministic check-in ID from goalId and date
 */
function generateCheckInId(goalId: string, date: string): string {
	return `checkin_${goalId}_${date}`.replace(/-/g, "");
}

interface CreateGoalInput {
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
}

interface LogCheckInInput {
	goalId: string;
	date: string; // YYYY-MM-DD
	value: number;
	notes?: string;
	source?: string;
}

interface UseGoalsReturn {
	goals: Goal[];
	checkIns: GoalCheckIn[];
	createGoal: (input: CreateGoalInput) => Goal;
	updateGoal: (
		goalId: string,
		updates: Partial<Omit<Goal, "id" | "createdAt" | "updatedAt">>,
	) => void;
	deleteGoal: (goalId: string) => void;
	archiveGoal: (goalId: string) => void;
	logCheckIn: (input: LogCheckInInput) => GoalCheckIn;
	deleteCheckIn: (checkInId: string) => void;
	getCheckInsForGoal: (goalId: string) => GoalCheckIn[];
	getLatestCheckIn: (goalId: string) => GoalCheckIn | undefined;
}

/**
 * Convert Zero goal row to app Goal type
 */
function convertZeroGoalToApp(row: any): Goal {
	return {
		id: row.id,
		name: row.name,
		description: row.description ?? undefined,
		identityStatement: row.identity_statement ?? undefined,
		category: row.category as GoalCategory | undefined,
		outcomeMetric: row.outcome_metric ?? undefined,
		outcomeTarget: row.outcome_target ?? undefined,
		outcomeUnit: row.outcome_unit ?? undefined,
		targetDate: row.target_date ? new Date(row.target_date) : undefined,
		color: row.color ?? undefined,
		icon: row.icon ?? undefined,
		sortOrder: row.sort_order ?? undefined,
		archived: row.archived ?? false,
		createdAt: row.created_at ? new Date(row.created_at) : new Date(),
		updatedAt: row.updated_at ? new Date(row.updated_at) : new Date(),
	};
}

/**
 * Convert Zero check-in row to app GoalCheckIn type
 */
function convertZeroCheckInToApp(row: any): GoalCheckIn {
	return {
		id: row.id,
		goalId: row.goal_id,
		date: row.date,
		value: row.value,
		notes: row.notes ?? undefined,
		source: row.source ?? undefined,
		createdAt: row.created_at ? new Date(row.created_at) : new Date(),
	};
}

export function useGoals(): UseGoalsReturn {
	const zero = useZero();
	const [goalsRows] = useQuery(queries.goals.all());
	const [checkInsRows] = useQuery(queries.goalCheckIns.all());

	const goals = useMemo(() => {
		return goalsRows.map(convertZeroGoalToApp);
	}, [goalsRows]);

	const checkIns = useMemo(() => {
		return checkInsRows.map(convertZeroCheckInToApp);
	}, [checkInsRows]);

	const createGoal = useCallback(
		(input: CreateGoalInput): Goal => {
			const id = generateGoalId();
			const timestamp = Date.now();

			zero.mutate(
				mutators.goals.create({
					id,
					name: input.name,
					description: input.description,
					identity_statement: input.identityStatement,
					category: input.category,
					outcome_metric: input.outcomeMetric,
					outcome_target: input.outcomeTarget,
					outcome_unit: input.outcomeUnit,
					target_date: input.targetDate?.getTime(),
					color: input.color,
					icon: input.icon,
					archived: false,
					timestamp,
				}),
			);

			return {
				id,
				name: input.name,
				description: input.description,
				identityStatement: input.identityStatement,
				category: input.category,
				outcomeMetric: input.outcomeMetric,
				outcomeTarget: input.outcomeTarget,
				outcomeUnit: input.outcomeUnit,
				targetDate: input.targetDate,
				color: input.color,
				icon: input.icon,
				archived: false,
				createdAt: new Date(timestamp),
				updatedAt: new Date(timestamp),
			};
		},
		[zero],
	);

	const updateGoal = useCallback(
		(
			goalId: string,
			updates: Partial<Omit<Goal, "id" | "createdAt" | "updatedAt">>,
		) => {
			const timestamp = Date.now();
			const coreUpdates: any = { id: goalId, timestamp };

			if (updates.name !== undefined) coreUpdates.name = updates.name;
			if (updates.description !== undefined)
				coreUpdates.description = updates.description;
			if (updates.identityStatement !== undefined)
				coreUpdates.identity_statement = updates.identityStatement;
			if (updates.category !== undefined)
				coreUpdates.category = updates.category;
			if (updates.outcomeMetric !== undefined)
				coreUpdates.outcome_metric = updates.outcomeMetric;
			if (updates.outcomeTarget !== undefined)
				coreUpdates.outcome_target = updates.outcomeTarget;
			if (updates.outcomeUnit !== undefined)
				coreUpdates.outcome_unit = updates.outcomeUnit;
			if (updates.targetDate !== undefined)
				coreUpdates.target_date = updates.targetDate?.getTime();
			if (updates.color !== undefined) coreUpdates.color = updates.color;
			if (updates.icon !== undefined) coreUpdates.icon = updates.icon;
			if (updates.sortOrder !== undefined)
				coreUpdates.sort_order = updates.sortOrder;
			if (updates.archived !== undefined)
				coreUpdates.archived = updates.archived;

			zero.mutate(mutators.goals.update(coreUpdates));
		},
		[zero],
	);

	const deleteGoal = useCallback(
		(goalId: string) => {
			zero.mutate(mutators.goals.delete({ id: goalId }));
		},
		[zero],
	);

	const archiveGoal = useCallback(
		(goalId: string) => {
			zero.mutate(
				mutators.goals.update({
					id: goalId,
					archived: true,
					timestamp: Date.now(),
				}),
			);
		},
		[zero],
	);

	const logCheckIn = useCallback(
		(input: LogCheckInInput): GoalCheckIn => {
			const id = generateCheckInId(input.goalId, input.date);
			const timestamp = Date.now();

			zero.mutate(
				mutators.goalCheckIns.upsert({
					id,
					goal_id: input.goalId,
					date: input.date,
					value: input.value,
					notes: input.notes,
					source: input.source ?? "manual",
					timestamp,
				}),
			);

			return {
				id,
				goalId: input.goalId,
				date: input.date,
				value: input.value,
				notes: input.notes,
				source: input.source ?? "manual",
				createdAt: new Date(timestamp),
			};
		},
		[zero],
	);

	const deleteCheckIn = useCallback(
		(checkInId: string) => {
			zero.mutate(mutators.goalCheckIns.delete({ id: checkInId }));
		},
		[zero],
	);

	const getCheckInsForGoal = useCallback(
		(goalId: string): GoalCheckIn[] => {
			return checkIns
				.filter((ci) => ci.goalId === goalId)
				.sort((a, b) => b.date.localeCompare(a.date));
		},
		[checkIns],
	);

	const getLatestCheckIn = useCallback(
		(goalId: string): GoalCheckIn | undefined => {
			const goalCheckIns = checkIns.filter((ci) => ci.goalId === goalId);
			if (goalCheckIns.length === 0) return undefined;
			return goalCheckIns.reduce((latest, ci) =>
				ci.date > latest.date ? ci : latest,
			);
		},
		[checkIns],
	);

	return {
		goals,
		checkIns,
		createGoal,
		updateGoal,
		deleteGoal,
		archiveGoal,
		logCheckIn,
		deleteCheckIn,
		getCheckInsForGoal,
		getLatestCheckIn,
	};
}
