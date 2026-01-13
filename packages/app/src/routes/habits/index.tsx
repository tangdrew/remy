/**
 * /habits route - Main habit tracking interface
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads habits and entries for instant navigation
 */

import { createFileRoute } from "@tanstack/react-router";
import { format } from "date-fns";
import { useState } from "react";
import { ContributionChart } from "@/components/habits/ContributionChart";
import { HabitDetailModal } from "@/components/habits/HabitDetailModal";
import { HabitList } from "@/components/habits/HabitList";
import { useHabits } from "@/hooks";
import type { Habit } from "@/types/habit";
import { queries } from "@/store/zero";

export const Route = createFileRoute("/habits/")({
	component: RouteComponent,
	// Zero doesn't support SSR
	ssr: false,
	// Preload habits and entries when navigating
	loader: async ({ context }) => {
		// Preload enabled habits and all entries
		// Guard against Zero not being initialized yet (first render before ZeroInit runs)
		context.zero?.run(queries.habits.enabled());
		context.zero?.run(queries.habitEntries.all());
	},
});

function RouteComponent() {
	const { habits, entries, logEntry } = useHabits();
	const [selectedHabit, setSelectedHabit] = useState<Habit | null>(null);
	const [detailModalOpen, setDetailModalOpen] = useState(false);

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
		// TODO: Implement new habit dialog
		console.log("New habit clicked");
	};

	return (
		<div className="container mx-auto py-6 space-y-6">
			{/* Contribution Chart */}
			<ContributionChart entries={entries} />

			{/* Habit List */}
			<HabitList
				habits={habits}
				entries={entries}
				onCheckIn={handleCheckIn}
				onHabitClick={handleHabitClick}
				onNewHabit={handleNewHabit}
			/>

			{/* Detail Modal */}
			<HabitDetailModal
				habit={selectedHabit}
				entries={entries}
				open={detailModalOpen}
				onOpenChange={setDetailModalOpen}
			/>
		</div>
	);
}
