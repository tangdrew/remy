/**
 * GoalList - Displays all active goals with a new goal button
 */

import type { Goal, GoalCheckIn, GoalProgress } from "../../types/goal";
import { Button } from "../ui/button";
import { GoalCard } from "./GoalCard";

interface GoalListProps {
	goals: Goal[];
	progressMap: Map<string, GoalProgress>;
	latestCheckIns: Map<string, GoalCheckIn>;
	onGoalClick: (goal: Goal) => void;
	onNewGoal: () => void;
	onEdit?: (goal: Goal) => void;
	onDelete?: (goalId: string) => void;
	onArchive?: (goalId: string) => void;
}

export function GoalList({
	goals,
	progressMap,
	latestCheckIns,
	onGoalClick,
	onNewGoal,
	onEdit,
	onDelete,
	onArchive,
}: GoalListProps) {
	const activeGoals = goals.filter((g) => !g.archived);

	return (
		<div className="space-y-4">
			<div className="flex justify-between items-center">
				<h2 className="text-2xl font-bold">Your Goals</h2>
				<Button onClick={onNewGoal}>New Goal</Button>
			</div>

			{activeGoals.length === 0 ? (
				<div className="text-center py-12 text-muted-foreground">
					<p className="text-lg mb-2">No goals yet</p>
					<p className="text-sm">
						Set your first goal to start tracking what matters!
					</p>
				</div>
			) : (
				<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
					{activeGoals.map((goal) => (
						<GoalCard
							key={goal.id}
							goal={goal}
							progress={progressMap.get(goal.id)}
							latestCheckIn={latestCheckIns.get(goal.id)}
							onClick={() => onGoalClick(goal)}
							onEdit={onEdit}
							onDelete={onDelete}
							onArchive={onArchive}
						/>
					))}
				</div>
			)}
		</div>
	);
}
