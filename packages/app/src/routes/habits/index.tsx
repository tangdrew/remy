/**
 * /habits route - Main habit tracking interface
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads habits and entries for instant navigation
 */

import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { useMemo, useState } from "react";
import { ContributionChart } from "@/components/habits/ContributionChart";
import { EditHabitDialog } from "@/components/habits/EditHabitDialog";
import { HabitDetailModal } from "@/components/habits/HabitDetailModal";
import {
	type HabitFilterState,
	HabitFilters,
} from "@/components/habits/HabitFilters";
import { HabitList } from "@/components/habits/HabitList";
import { NewHabitDialog } from "@/components/habits/NewHabitDialog";
import { useGoals, useHabits } from "@/hooks";
import { queries, useQuery } from "@/store/zero";
import type { Habit } from "@/types/habit";

export const Route = createFileRoute("/habits/")({
	component: RouteComponent,
	// Zero doesn't support SSR
	ssr: false,
	// Preload habits and entries when navigating
	loader: async ({ context }) => {
		context.zero?.run(queries.habits.all());
		context.zero?.run(queries.habitEntries.all());
		context.zero?.run(queries.goals.active());
	},
});

function RouteComponent() {
	const {
		habits,
		entries,
		logEntry,
		createHabit,
		updateHabit,
		deleteHabit,
		archiveHabit,
	} = useHabits();
	const { goals } = useGoals();
	const [habitsRows] = useQuery(queries.habits.all());
	const [selectedHabit, setSelectedHabit] = useState<Habit | null>(null);
	const [detailModalOpen, setDetailModalOpen] = useState(false);
	const [newHabitOpen, setNewHabitOpen] = useState(false);
	const [editHabit, setEditHabit] = useState<Habit | null>(null);
	const [editHabitOpen, setEditHabitOpen] = useState(false);

	// Filter state
	const [filters, setFilters] = useState<HabitFilterState>({
		frequencyType: "all",
		enabledStatus: "enabled", // Default to showing only enabled habits
		trackingType: "all",
	});

	// Apply filters to habits
	const filteredHabits = useMemo(() => {
		// Create a map of habit IDs to raw rows for filtering
		const rowMap = new Map(habitsRows.map((row) => [row.id, row]));

		return habits.filter((habit) => {
			const row = rowMap.get(habit.id);
			if (!row) return false;

			// Filter by frequency type
			if (
				filters.frequencyType !== "all" &&
				row.frequency_type !== filters.frequencyType
			) {
				return false;
			}

			// Filter by enabled status
			if (filters.enabledStatus === "enabled" && !row.enabled) {
				return false;
			}
			if (filters.enabledStatus === "disabled" && row.enabled) {
				return false;
			}

			// Filter by tracking type
			if (
				filters.trackingType !== "all" &&
				row.tracking_type !== filters.trackingType
			) {
				return false;
			}

			return true;
		});
	}, [habits, habitsRows, filters]);

	const handleCheckIn = (habitId: string, completed: boolean | number) => {
		const today = format(new Date(), "yyyy-MM-dd");
		logEntry({
			habitId,
			date: today,
			completed,
		});
	};

	const handleHabitClick = (habit: Habit) => {
		setSelectedHabit(habit);
		setDetailModalOpen(true);
	};

	const handleNewHabit = () => {
		setNewHabitOpen(true);
	};

	// Handler for logging entries from the calendar (past dates)
	const handleLogEntry = (
		habitId: string,
		date: string,
		completed: boolean,
	) => {
		logEntry({ habitId, date, completed });
	};

	const handleEditHabit = (habit: Habit) => {
		setEditHabit(habit);
		setEditHabitOpen(true);
	};

	return (
		<div className="container mx-auto p-4 md:py-6 space-y-4 md:space-y-6">
			{/* Contribution Chart */}
			<ContributionChart entries={entries} />

			{/* Filters */}
			<HabitFilters filters={filters} onFiltersChange={setFilters} />

			{/* Habit List */}
			<HabitList
				habits={filteredHabits}
				entries={entries}
				goals={goals}
				onCheckIn={handleCheckIn}
				onHabitClick={handleHabitClick}
				onNewHabit={handleNewHabit}
				onEdit={handleEditHabit}
				onDelete={deleteHabit}
				onArchive={archiveHabit}
			/>

			{/* Detail Modal */}
			<HabitDetailModal
				habit={selectedHabit}
				entries={entries}
				open={detailModalOpen}
				onOpenChange={setDetailModalOpen}
				onLogEntry={handleLogEntry}
			/>

			{/* New Habit Dialog */}
			<NewHabitDialog
				open={newHabitOpen}
				onOpenChange={setNewHabitOpen}
				onCreateHabit={createHabit}
				goals={goals}
			/>

			{/* Edit Habit Dialog */}
			{editHabit && (
				<EditHabitDialog
					habit={editHabit}
					open={editHabitOpen}
					onOpenChange={setEditHabitOpen}
					onUpdateHabit={updateHabit}
					goals={goals}
				/>
			)}
		</div>
	);
}
