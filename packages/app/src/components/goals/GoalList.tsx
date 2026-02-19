/**
 * GoalList - Displays all active goals with a new goal button
 */

import type { Goal, GoalCheckIn, GoalProgress } from "../../types/goal";
import { Button } from "../ui/button";
import { GoalCard } from "./GoalCard";
import { PlusIcon, TargetIcon } from "lucide-react";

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
		<div className="space-y-6">
			<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
				<div className="space-y-1">
					<h2 className="text-2xl font-bold tracking-tight">Focus</h2>
					<p className="text-muted-foreground">
						Track your progress towards your most important objectives.
					</p>
				</div>
				<Button onClick={onNewGoal} className="shrink-0 gap-2">
					<PlusIcon className="h-4 w-4" />
					New Goal
				</Button>
			</div>

			{activeGoals.length === 0 ? (
				<div className="flex flex-col items-center justify-center py-16 text-center border-2 border-dashed rounded-xl bg-muted/20">
					<div className="bg-background p-4 rounded-full mb-4 shadow-sm">
						<TargetIcon className="h-8 w-8 text-muted-foreground" />
					</div>
					<h3 className="text-lg font-semibold mb-2">No goals set yet</h3>
					<p className="text-muted-foreground max-w-sm mb-6">
						Goals help you stay focused and track your progress. Create your first goal to get started.
					</p>
					<Button onClick={onNewGoal} variant="outline" className="gap-2">
						<PlusIcon className="h-4 w-4" />
						Create Goal
					</Button>
				</div>
			) : (
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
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
