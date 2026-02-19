/**
 * GoalDetailModal - Detailed view of a goal with linked habits and check-ins
 */

import { format } from "date-fns";
import { Link2, Plus, Target, TrendingUp, Calendar, History } from "lucide-react";
import type { Goal, GoalCheckIn, GoalProgress } from "../../types/goal";
import type { Habit } from "../../types/habit";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Progress } from "../ui/progress";
import { cn } from "@/lib/utils";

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
	health: "bg-green-500/15 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800",
	relationships:
		"bg-pink-500/15 text-pink-700 dark:text-pink-400 border-pink-200 dark:border-pink-800",
	career: "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-200 dark:border-blue-800",
	finances:
		"bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800",
	personal:
		"bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-200 dark:border-purple-800",
	learning:
		"bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-200 dark:border-orange-800",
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
			<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto sm:rounded-xl">
				<DialogHeader className="space-y-4 pb-4 border-b">
					<div className="flex flex-col gap-2">
						{goal.category && (
							<div className="flex">
								<Badge
									variant="outline"
									className={cn(
										"text-[10px] uppercase tracking-wider font-semibold border px-2 py-0.5 rounded-full",
										categoryColors[goal.category] || "bg-muted text-muted-foreground"
									)}
								>
									{goal.category}
								</Badge>
							</div>
						)}
						<DialogTitle className="text-2xl font-bold leading-tight">
							{goal.name}
						</DialogTitle>
					</div>

					{/* Identity Statement */}
					{goal.identityStatement && (
						<div className="bg-muted/30 p-3 rounded-lg border border-border/50">
							<p className="text-muted-foreground italic text-sm">
								"{goal.identityStatement}"
							</p>
						</div>
					)}
				</DialogHeader>

				<div className="space-y-8 py-2">
					{/* Description */}
					{goal.description && (
						<div className="space-y-2">
							<h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider">
								Why this matters
							</h3>
							<p className="text-sm leading-relaxed">
								{goal.description}
							</p>
						</div>
					)}

					<div className="grid gap-6 md:grid-cols-2">
						{/* Outcome Metric Section */}
						{goal.outcomeMetric && (
							<div className="space-y-3">
								<div className="flex items-center justify-between">
									<h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
										<Target className="h-4 w-4" />
										Outcome
									</h3>
									{onLogCheckIn && (
										<Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={onLogCheckIn}>
											<Plus className="mr-1 h-3 w-3" />
											Log Check-in
										</Button>
									)}
								</div>
								
								<div className="bg-card border rounded-xl p-4 shadow-sm">
									<div className="text-sm text-muted-foreground mb-1 font-medium">
										{goal.outcomeMetric}
									</div>
									<div className="flex items-baseline gap-2">
										<span className="text-3xl font-bold tracking-tight">
											{checkIns.length > 0 ? checkIns[0].value : "—"}
										</span>
										<span className="text-sm font-medium text-muted-foreground">
											{goal.outcomeUnit}
											{goal.outcomeTarget && ` / ${goal.outcomeTarget} ${goal.outcomeUnit}`}
										</span>
									</div>
								</div>

								{/* Mini History */}
								{checkIns.length > 0 && (
									<div className="space-y-2">
										<div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5 mt-2">
											<History className="h-3 w-3" />
											Recent History
										</div>
										<div className="space-y-1 max-h-32 overflow-y-auto pr-1">
											{checkIns.slice(0, 5).map((ci) => (
												<div
													key={ci.id}
													className="flex items-center justify-between text-xs py-1.5 px-2 rounded-md hover:bg-muted/50 transition-colors"
												>
													<span className="text-muted-foreground">
														{format(new Date(ci.date), "MMM d")}
													</span>
													<span className="font-medium">
														{ci.value} {goal.outcomeUnit}
													</span>
												</div>
											))}
										</div>
									</div>
								)}
							</div>
						)}

						{/* Linked Habits */}
						<div className="space-y-3">
							<div className="flex items-center justify-between">
								<h3 className="text-sm font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-2">
									<TrendingUp className="h-4 w-4" />
									Habits
								</h3>
								{onLinkHabits && (
									<Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={onLinkHabits}>
										<Link2 className="mr-1 h-3 w-3" />
										Link
									</Button>
								)}
							</div>

							{linkedHabits.length === 0 ? (
								<div className="border border-dashed rounded-xl p-6 text-center text-muted-foreground text-sm">
									No habits linked yet
								</div>
							) : (
								<div className="space-y-3">
									{progress?.habits.map((hp) => (
										<div
											key={hp.habitId}
											className="border rounded-lg p-3 space-y-2 bg-card/50"
										>
											<div className="flex items-center justify-between text-sm font-medium">
												<span className="truncate">{hp.habitName}</span>
												<span className="tabular-nums">
													{hp.percentage}%
												</span>
											</div>
											<Progress value={hp.percentage} className="h-1.5" />
											<div className="flex justify-between text-xs text-muted-foreground">
												<span>Consistency</span>
												<span>{hp.completed}/{hp.target} this week</span>
											</div>
										</div>
									))}
								</div>
							)}
						</div>
					</div>

					{/* Meta info */}
					<div className="pt-4 border-t flex items-center gap-6 text-xs text-muted-foreground">
						<div className="flex items-center gap-1.5">
							<Calendar className="h-3.5 w-3.5" />
							Created {format(goal.createdAt, "MMM d, yyyy")}
						</div>
						{goal.targetDate && (
							<div className="flex items-center gap-1.5">
								<Target className="h-3.5 w-3.5" />
								Target: {format(goal.targetDate, "MMM d, yyyy")}
							</div>
						)}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
