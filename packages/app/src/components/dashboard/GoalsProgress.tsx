/**
 * Dashboard widget showing goal progress overview
 */

import { Link } from "@tanstack/react-router";
import { endOfWeek, format, startOfWeek } from "date-fns";
import { useMemo } from "react";
import {
	Card,
	CardContent,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useGoals } from "@/hooks/use-goals";
import { useHabits } from "@/hooks/use-habits";
import { calculateGoalProgress } from "@/lib/goal-utils";

export function GoalsProgress() {
	const { goals, getLatestCheckIn } = useGoals();
	const { habits, entries } = useHabits();

	const activeGoals = goals.filter((g) => !g.archived);

	const now = new Date();
	const weekStart = format(
		startOfWeek(now, { weekStartsOn: 1 }),
		"yyyy-MM-dd",
	);
	const weekEnd = format(endOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd");

	// Calculate progress for top 3 active goals
	const goalProgresses = useMemo(() => {
		return activeGoals.slice(0, 3).map((goal) => ({
			goal,
			progress: calculateGoalProgress(
				goal.id,
				habits,
				entries,
				weekStart,
				weekEnd,
				getLatestCheckIn(goal.id),
			),
		}));
	}, [activeGoals, habits, entries, weekStart, weekEnd, getLatestCheckIn]);

	if (activeGoals.length === 0) {
		return (
			<Card>
				<CardHeader>
					<CardTitle>Goal Progress</CardTitle>
				</CardHeader>
				<CardContent>
					<div className="text-muted-foreground text-center py-8">
						<p className="mb-2">No goals yet.</p>
						<p className="text-sm">Set your first goal.</p>
					</div>
				</CardContent>
				<CardFooter>
					<Link
						to="/goals"
						className="text-primary hover:text-primary/80 text-sm font-medium transition-colors"
					>
						Create your first goal →
					</Link>
				</CardFooter>
			</Card>
		);
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>Goal Progress</CardTitle>
			</CardHeader>
			<CardContent className="space-y-4">
				{goalProgresses.map(({ goal, progress }) => (
					<div key={goal.id} className="space-y-1">
						<div className="flex justify-between text-sm">
							<span className="truncate">{goal.name}</span>
							<span className="text-muted-foreground font-medium ml-2">
								{progress.overallPercentage}%
							</span>
						</div>
						<Progress value={progress.overallPercentage} className="h-1.5" />
					</div>
				))}
			</CardContent>
			<CardFooter>
				<Link
					to="/goals"
					className="text-primary hover:text-primary/80 text-sm font-medium transition-colors"
				>
					View all →
				</Link>
			</CardFooter>
		</Card>
	);
}
