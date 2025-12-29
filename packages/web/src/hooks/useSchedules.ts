/**
 * useSchedules - Hook for managing schedules
 *
 * Provides data fetching and mutation operations for schedules.
 */

import type {
	CreateScheduleInput,
	Schedule,
	UpdateScheduleInput,
} from "@remy/core";
import { useCallback, useEffect, useState } from "react";
import {
	createSchedule,
	deleteSchedule,
	fetchSchedules,
	triggerSchedule,
	updateSchedule,
} from "../lib/hub-client";

interface UseSchedulesResult {
	schedules: Schedule[];
	loading: boolean;
	error: string | null;
	runningSchedules: Set<string>;
	refetch: () => Promise<void>;
	createNewSchedule: (data: CreateScheduleInput) => Promise<Schedule | null>;
	updateScheduleById: (
		id: string,
		data: UpdateScheduleInput,
	) => Promise<Schedule | null>;
	deleteScheduleById: (id: string) => Promise<boolean>;
	runScheduleNow: (id: string) => Promise<boolean>;
}

/**
 * Hook to fetch and manage schedules
 *
 * Returns schedules data with loading/error states and refetch capability.
 * Provides CRUD operations with optimistic updates.
 */
export function useSchedules(): UseSchedulesResult {
	const [schedules, setSchedules] = useState<Schedule[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [runningSchedules, setRunningSchedules] = useState<Set<string>>(
		new Set(),
	);

	const loadSchedules = useCallback(async () => {
		try {
			setLoading(true);
			setError(null);
			const data = await fetchSchedules();
			setSchedules(data);
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to fetch schedules",
			);
			console.error("Error fetching schedules:", err);
		} finally {
			setLoading(false);
		}
	}, []);

	// Load schedules on mount
	useEffect(() => {
		loadSchedules();
	}, [loadSchedules]);

	// Create a new schedule
	const createNewSchedule = useCallback(
		async (data: CreateScheduleInput): Promise<Schedule | null> => {
			try {
				const newSchedule = await createSchedule(data);
				setSchedules((current) => [...current, newSchedule]);
				return newSchedule;
			} catch (err) {
				setError(
					err instanceof Error ? err.message : "Failed to create schedule",
				);
				console.error("Error creating schedule:", err);
				return null;
			}
		},
		[],
	);

	// Update a schedule with optimistic update
	const updateScheduleById = useCallback(
		async (id: string, data: UpdateScheduleInput): Promise<Schedule | null> => {
			const prevSchedules = schedules;
			try {
				// Optimistic update
				setSchedules((current) =>
					current.map((schedule) =>
						schedule.id === id ? { ...schedule, ...data } : schedule,
					),
				);

				// Perform actual update
				const updated = await updateSchedule(id, data);

				// Update with server response
				setSchedules((current) =>
					current.map((schedule) => (schedule.id === id ? updated : schedule)),
				);

				return updated;
			} catch (err) {
				// Revert optimistic update on error
				setSchedules(prevSchedules);
				setError(
					err instanceof Error ? err.message : "Failed to update schedule",
				);
				console.error("Error updating schedule:", err);
				return null;
			}
		},
		[schedules],
	);

	// Delete a schedule with optimistic update
	const deleteScheduleById = useCallback(
		async (id: string): Promise<boolean> => {
			const prevSchedules = schedules;
			try {
				// Optimistic update
				setSchedules((current) => current.filter((s) => s.id !== id));

				// Perform actual delete
				await deleteSchedule(id);

				return true;
			} catch (err) {
				// Revert optimistic update on error
				setSchedules(prevSchedules);
				setError(
					err instanceof Error ? err.message : "Failed to delete schedule",
				);
				console.error("Error deleting schedule:", err);
				return false;
			}
		},
		[schedules],
	);

	// Run a schedule immediately
	const runScheduleNow = useCallback(async (id: string): Promise<boolean> => {
		try {
			setRunningSchedules((current) => new Set(current).add(id));

			await triggerSchedule(id);

			// Refetch to get updated lastRunAt
			await loadSchedules();

			return true;
		} catch (err) {
			setError(
				err instanceof Error ? err.message : "Failed to trigger schedule",
			);
			console.error("Error triggering schedule:", err);
			return false;
		} finally {
			setRunningSchedules((current) => {
				const next = new Set(current);
				next.delete(id);
				return next;
			});
		}
	}, [loadSchedules]);

	return {
		schedules,
		loading,
		error,
		runningSchedules,
		refetch: loadSchedules,
		createNewSchedule,
		updateScheduleById,
		deleteScheduleById,
		runScheduleNow,
	};
}
