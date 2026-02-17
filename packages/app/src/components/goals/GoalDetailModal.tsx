/**
 * GoalDetailModal - Detailed view of a goal with linked habits and check-ins
 */

import { format } from "date-fns";
import { Link2, Plus } from "lucide-react";
import type { Goal, GoalCheckIn, GoalProgress } from "../../types/goal";
import type { Habit } from "../../types/habit";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Progress } from "../ui/progress";

interface GoalDetailModalProps {
	goal: Goal | null;
	progress?: GoalProgress;
	checkIns: GoalCheckIn[];
	linkedHabits: Habit[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onLogCheckIn?: () => void;
	onLinkHabits?: () => void;
}

const categoryColors: Record<string, string> = {
	health: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
	relationships:
		"bg-pink-100 text-pink-800 dark:bg-pink-900 dark:text-pink-200",
	career: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
	finances:
		"bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
	personal:
		"bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
	learning:
		"bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200",
};

export function GoalDetailModal({
	goal,
	progress,
	checkIns,
	linkedHabits,
	open,
	onOpenChange,
	onLogCheckIn,
	onLinkHabits,
}: GoalDetailModalProps) {
	if (!goal) return null;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle className="flex items-center gap-2">
						<span>{goal.name}</span>
						{goal.category && (
							<Badge
								variant="secondary"
								className={`text-xs ${categoryColors[goal.category] || ""}`}
							>
								{goal.category}
							</Badge>
						)}
					</DialogTitle>
				</DialogHeader>

				<div className="space-y-6">
					{/* Identity Statement */}
					{goal.identityStatement && (
						<p className="text-muted-foreground italic">
							"{goal.identityStatement}"
						</p>
					)}

					{/* Description */}
					{goal.description && (
						<p className="text-sm text-muted-foreground">
							{goal.description}
						</p>
					)}

					{/* Outcome Metric Section */}
					{goal.outcomeMetric && (
						<div className="bg-muted rounded-lg p-4 space-y-3">
							<div className="flex items-center justify-between">
								<h3 className="font-medium">
									{goal.outcomeMetric}
								</h3>
								{onLogCheckIn && (
									<Button size="sm" variant="outline" onClick={onLogCheckIn}>
										<Plus className="mr-1 h-3 w-3" />
										Log Check-in
									</Button>
								)}
							</div>
							{checkIns.length > 0 && (
								<div className="text-2xl font-bold">
									{checkIns[0].value}
									{goal.outcomeUnit}
									{goal.outcomeTarget && (
										<span className="text-base font-normal text-muted-foreground ml-2">
											→ {goal.outcomeTarget}
											{goal.outcomeUnit}
										</span>
									)}
								</div>
							)}
						</div>
					)}

					{/* Linked Habits */}
					<div className="space-y-3">
						<div className="flex items-center justify-between">
							<h3 className="font-medium">Linked Habits</h3>
							{onLinkHabits && (
								<Button size="sm" variant="outline" onClick={onLinkHabits}>
									<Link2 className="mr-1 h-3 w-3" />
									Link Habit
								</Button>
							)}
						</div>

						{linkedHabits.length === 0 ? (
							<p className="text-sm text-muted-foreground py-2">
								No habits linked yet. Link habits to track lead indicators.
							</p>
						) : (
							<div className="space-y-2">
								{progress?.habits.map((hp) => (
									<div
										key={hp.habitId}
										className="flex items-center gap-3 p-2 rounded bg-muted/50"
									>
										<span className="text-sm flex-1 truncate">
											{hp.habitName}
										</span>
										<span className="text-xs text-muted-foreground w-12 text-right">
											{hp.completed}/{hp.target}
										</span>
										<div className="w-24">
											<Progress value={hp.percentage} className="h-1.5" />
										</div>
										<span className="text-xs font-medium w-10 text-right">
											{hp.percentage}%
										</span>
									</div>
								))}
							</div>
						)}
					</div>

					{/* Check-in History */}
					{goal.outcomeMetric && checkIns.length > 0 && (
						<div className="space-y-3">
							<h3 className="font-medium">Check-in History</h3>
							<div className="space-y-1 max-h-48 overflow-y-auto">
								{checkIns.map((ci) => (
									<div
										key={ci.id}
										className="flex items-center gap-3 text-sm py-1.5 border-b border-border/50 last:border-0"
									>
										<span className="text-muted-foreground w-24">
											{ci.date}
										</span>
										<span className="font-medium">
											{ci.value}
											{goal.outcomeUnit}
										</span>
										{ci.notes && (
											<span className="text-muted-foreground truncate flex-1">
												{ci.notes}
											</span>
										)}
									</div>
								))}
							</div>
						</div>
					)}

					{/* Meta info */}
					<div className="text-sm text-muted-foreground">
						<p>Created on {format(goal.createdAt, "MMMM d, yyyy")}</p>
						{goal.targetDate && (
							<p>Target: {format(goal.targetDate, "MMMM d, yyyy")}</p>
						)}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
