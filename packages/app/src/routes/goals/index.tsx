/**
 * /goals route - Main goal tracking interface
 *
 * Following habits route patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads goals, check-ins, habits, and entries for instant navigation
 */

import { createFileRoute } from "@tanstack/react-router";
import { format, startOfWeek, endOfWeek } from "date-fns";
import { useMemo, useState } from "react";
import { CheckInDialog } from "@/components/goals/CheckInDialog";
import { EditGoalDialog } from "@/components/goals/EditGoalDialog";
import { GoalDetailModal } from "@/components/goals/GoalDetailModal";
import { GoalList } from "@/components/goals/GoalList";
import { LinkHabitDialog } from "@/components/goals/LinkHabitDialog";
import { NewGoalDialog } from "@/components/goals/NewGoalDialog";
import { useGoals, useHabits } from "@/hooks";
import { calculateGoalProgress } from "@/lib/goal-utils";
import { queries } from "@/store/zero";
import type { Goal, GoalCheckIn } from "@/types/goal";

export const Route = createFileRoute("/goals/")({
	component: RouteComponent,
	ssr: false,
	loader: async ({ context }) => {
		context.zero?.run(queries.goals.all());
		context.zero?.run(queries.goalCheckIns.all());
		context.zero?.run(queries.habits.all());
		context.zero?.run(queries.habitEntries.all());
	},
});

function RouteComponent() {
	const {
		goals,
		createGoal,
		updateGoal,
		deleteGoal,
		archiveGoal,
		logCheckIn,
		getCheckInsForGoal,
		getLatestCheckIn,
	} = useGoals();
	const { habits, entries, updateHabit } = useHabits();

	const [selectedGoal, setSelectedGoal] = useState<Goal | null>(null);
	const [newGoalOpen, setNewGoalOpen] = useState(false);
	const [editGoal, setEditGoal] = useState<Goal | null>(null);
	const [editGoalOpen, setEditGoalOpen] = useState(false);
	const [detailOpen, setDetailOpen] = useState(false);
	const [checkInOpen, setCheckInOpen] = useState(false);
	const [linkHabitOpen, setLinkHabitOpen] = useState(false);

	// Calculate progress for all goals (this week)
	const now = new Date();
	const weekStart = format(startOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd");
	const weekEnd = format(endOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd");

	const progressMap = useMemo(() => {
		const map = new Map<string, ReturnType<typeof calculateGoalProgress>>();
		for (const goal of goals) {
			const latest = getLatestCheckIn(goal.id);
			map.set(
				goal.id,
				calculateGoalProgress(
					goal.id,
					habits,
					entries,
					weekStart,
					weekEnd,
					latest,
				),
			);
		}
		return map;
	}, [goals, habits, entries, weekStart, weekEnd, getLatestCheckIn]);

	const latestCheckIns = useMemo(() => {
		const map = new Map<string, GoalCheckIn>();
		for (const goal of goals) {
			const latest = getLatestCheckIn(goal.id);
			if (latest) map.set(goal.id, latest);
		}
		return map;
	}, [goals, getLatestCheckIn]);

	const handleGoalClick = (goal: Goal) => {
		setSelectedGoal(goal);
		setDetailOpen(true);
	};

	const handleEditGoal = (goal: Goal) => {
		setEditGoal(goal);
		setEditGoalOpen(true);
	};

	const handleLogCheckIn = () => {
		setCheckInOpen(true);
	};

	const handleLinkHabits = () => {
		setLinkHabitOpen(true);
	};

	const handleLinkHabitsSave = (habitIds: string[]) => {
		for (const habitId of habitIds) {
			updateHabit(habitId, { goalId: selectedGoal?.id });
		}
	};

	const handleUnlinkHabits = (habitIds: string[]) => {
		for (const habitId of habitIds) {
			updateHabit(habitId, { goalId: undefined });
		}
	};

	// Get linked habits for detail modal
	const linkedHabits = useMemo(() => {
		if (!selectedGoal) return [];
		return habits.filter(
			(h) => h.goalId === selectedGoal.id && !h.archived,
		);
	}, [selectedGoal, habits]);

	// Get check-ins for detail modal
	const selectedGoalCheckIns = useMemo(() => {
		if (!selectedGoal) return [];
		return getCheckInsForGoal(selectedGoal.id);
	}, [selectedGoal, getCheckInsForGoal]);

	return (
		<div className="container mx-auto p-4 md:py-6 space-y-4 md:space-y-6">
			<GoalList
				goals={goals}
				progressMap={progressMap}
				latestCheckIns={latestCheckIns}
				onGoalClick={handleGoalClick}
				onNewGoal={() => setNewGoalOpen(true)}
				onEdit={handleEditGoal}
				onDelete={deleteGoal}
				onArchive={archiveGoal}
			/>

			<GoalDetailModal
				goal={selectedGoal}
				progress={
					selectedGoal ? progressMap.get(selectedGoal.id) : undefined
				}
				checkIns={selectedGoalCheckIns}
				linkedHabits={linkedHabits}
				open={detailOpen}
				onOpenChange={setDetailOpen}
				onLogCheckIn={
					selectedGoal?.outcomeMetric ? handleLogCheckIn : undefined
				}
				onLinkHabits={handleLinkHabits}
			/>

			<NewGoalDialog
				open={newGoalOpen}
				onOpenChange={setNewGoalOpen}
				onCreateGoal={createGoal}
			/>

			{editGoal && (
				<EditGoalDialog
					goal={editGoal}
					open={editGoalOpen}
					onOpenChange={setEditGoalOpen}
					onUpdateGoal={updateGoal}
				/>
			)}

			{selectedGoal && (
				<CheckInDialog
					goal={selectedGoal}
					open={checkInOpen}
					onOpenChange={setCheckInOpen}
					onLogCheckIn={logCheckIn}
				/>
			)}

			{selectedGoal && (
				<LinkHabitDialog
					goal={selectedGoal}
					habits={habits}
					open={linkHabitOpen}
					onOpenChange={setLinkHabitOpen}
					onLinkHabits={handleLinkHabitsSave}
					onUnlinkHabits={handleUnlinkHabits}
				/>
			)}
		</div>
	);
}
