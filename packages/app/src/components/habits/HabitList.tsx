/**
 * HabitList - Displays all active habits with a new habit button
 */

import { format } from "date-fns";
import { calculateStreak } from "../../lib/streak-utils";
import type { Habit, HabitEntry } from "../../types/habit";
import { Button } from "../ui/button";
import { HabitCard } from "./HabitCard";

interface HabitListProps {
	habits: Habit[];
	entries: HabitEntry[];
	onCheckIn: (habitId: string, completed: boolean | number) => void;
	onHabitClick: (habit: Habit) => void;
	onNewHabit: () => void;
	onEdit?: (habit: Habit) => void;
	onDelete?: (habitId: string) => void;
	onArchive?: (habitId: string) => void;
}

export function HabitList({
	habits,
	entries,
	onCheckIn,
	onHabitClick,
	onNewHabit,
	onEdit,
	onDelete,
	onArchive,
}: HabitListProps) {
	const today = format(new Date(), "yyyy-MM-dd");
	const activeHabits = habits.filter((h) => !h.archived);

	return (
		<div className="space-y-4">
			<div className="flex justify-between items-center">
				<h2 className="text-2xl font-bold">Your Habits</h2>
				<Button onClick={onNewHabit}>New Habit</Button>
			</div>

			{activeHabits.length === 0 ? (
				<div className="text-center py-12 text-muted-foreground">
					<p className="text-lg mb-2">No habits yet</p>
					<p className="text-sm">Create your first habit to get started!</p>
				</div>
			) : (
				<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
					{activeHabits.map((habit) => {
						const habitEntries = entries.filter((e) => e.habitId === habit.id);
						const todayEntry = habitEntries.find((e) => e.date === today);
						const streak = calculateStreak(habitEntries);

						return (
							<HabitCard
								key={habit.id}
								habit={habit}
								entry={todayEntry}
								streak={streak}
								onCheckIn={(completed) => onCheckIn(habit.id, completed)}
								onClick={() => onHabitClick(habit)}
								onEdit={onEdit}
								onDelete={onDelete}
								onArchive={onArchive}
							/>
						);
					})}
				</div>
			)}
		</div>
	);
}
