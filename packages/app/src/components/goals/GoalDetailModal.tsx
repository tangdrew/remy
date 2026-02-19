/**
 * GoalDetailModal - Detailed view of a goal with linked habits and check-ins
 */

import { format } from "date-fns";
import { Link2, Plus, Target, TrendingUp, Calendar, History, ArrowRight } from "lucide-react";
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
			<DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto sm:rounded-xl p-0 gap-0">
				{/* Header */}
				<DialogHeader className="p-6 pb-4 border-b space-y-4">
					<div className="flex flex-col gap-3">
						<div className="flex items-center justify-between">
							{goal.category && (
								<Badge
									variant="outline"
									className={cn(
										"text-[10px] uppercase tracking-wider font-semibold border px-2 py-0.5 rounded-full",
										categoryColors[goal.category] || "bg-muted text-muted-foreground"
									)}
								>
									{goal.category}
								</Badge>
							)}
							{goal.targetDate && (
								<div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground bg-muted/30 px-2 py-1 rounded-full border border-border/50">
									<Target className="h-3.5 w-3.5" />
									Target: {format(goal.targetDate, "MMM d, yyyy")}
								</div>
							)}
						</div>
						
						<DialogTitle className="text-2xl sm:text-3xl font-bold leading-tight tracking-tight">
							{goal.name}
						</DialogTitle>
					</div>

					{/* Identity Statement */}
					{goal.identityStatement && (
						<div className="relative pl-4 border-l-2 border-primary/20 py-1">
							<p className="text-muted-foreground italic text-sm sm:text-base leading-relaxed">
								"{goal.identityStatement}"
							</p>
						</div>
					)}
				</DialogHeader>

				<div className="p-6 space-y-8">
					{/* Description */}
					{goal.description && (
						<div className="space-y-2">
							<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
								Why this matters
							</h3>
							<p className="text-sm leading-relaxed text-foreground/90 max-w-prose">
								{goal.description}
							</p>
						</div>
					)}

					<div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
						{/* Left Column: Outcome & Habits */}
						<div className="space-y-8">
							{/* Outcome Metric Section */}
							{goal.outcomeMetric && (
								<div className="space-y-3">
									<div className="flex items-center justify-between">
										<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
											<Target className="h-4 w-4" />
											Outcome Tracking
										</h3>
										{onLogCheckIn && (
											<Button size="sm" variant="ghost" className="h-7 px-2 text-xs hover:bg-muted" onClick={onLogCheckIn}>
												<Plus className="mr-1.5 h-3.5 w-3.5" />
												Log Check-in
											</Button>
										)}
									</div>
									
									<div className="bg-muted/30 border rounded-xl p-5 shadow-sm relative overflow-hidden group">
										<div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
											<Target className="h-24 w-24" />
										</div>
										<div className="relative z-10 space-y-1">
											<div className="text-sm font-medium text-muted-foreground">
												Current Status
											</div>
											<div className="flex items-baseline gap-3 flex-wrap">
												<span className="text-4xl font-bold tracking-tight">
													{checkIns.length > 0 ? checkIns[0].value : "—"}
												</span>
												<span className="text-lg font-medium text-muted-foreground">
													{goal.outcomeUnit}
												</span>
												{goal.outcomeTarget && (
													<div className="flex items-center gap-2 text-muted-foreground/60 text-sm ml-1 font-medium">
														<ArrowRight className="h-3.5 w-3.5" />
														<span>Target: {goal.outcomeTarget} {goal.outcomeUnit}</span>
													</div>
												)}
											</div>
											<div className="pt-2 text-xs text-muted-foreground font-medium">
												{checkIns.length > 0 
													? `Last updated ${format(new Date(checkIns[0].date), "MMM d, yyyy")}`
													: "No check-ins yet"
												}
											</div>
										</div>
									</div>
								</div>
							)}

							{/* Linked Habits */}
							<div className="space-y-3">
								<div className="flex items-center justify-between">
									<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
										<TrendingUp className="h-4 w-4" />
										Linked Habits
									</h3>
									{onLinkHabits && (
										<Button size="sm" variant="ghost" className="h-7 px-2 text-xs hover:bg-muted" onClick={onLinkHabits}>
											<Link2 className="mr-1.5 h-3.5 w-3.5" />
											Link Habit
										</Button>
									)}
								</div>

								{linkedHabits.length === 0 ? (
									<div className="border border-dashed rounded-xl p-8 text-center space-y-2 bg-muted/10">
										<TrendingUp className="h-8 w-8 text-muted-foreground/30 mx-auto" />
										<p className="text-sm text-muted-foreground">No habits linked yet</p>
										<Button size="sm" variant="outline" onClick={onLinkHabits}>
											Link your first habit
										</Button>
									</div>
								) : (
									<div className="space-y-3">
										{progress?.habits.map((hp) => (
											<div
												key={hp.habitId}
												className="group border rounded-lg p-3 space-y-3 bg-card hover:bg-accent/5 transition-colors shadow-sm"
											>
												<div className="flex items-center justify-between">
													<span className="text-sm font-medium truncate pr-4">{hp.habitName}</span>
													<div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/50 px-2 py-0.5 rounded-md">
														<span className="font-medium text-foreground">{hp.completed}/{hp.target}</span>
														<span>this week</span>
													</div>
												</div>
												<div className="space-y-1.5">
													<div className="flex justify-between text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
														<span>Consistency</span>
														<span>{hp.percentage}%</span>
													</div>
													<Progress 
														value={hp.percentage} 
														className="h-2" 
														indicatorClassName={cn(
															"transition-all duration-500",
															hp.percentage >= 80 ? "bg-green-500" :
															hp.percentage >= 50 ? "bg-blue-500" :
															"bg-orange-500"
														)}
													/>
												</div>
											</div>
										))}
									</div>
								)}
							</div>
						</div>

						{/* Right Column: History */}
						{goal.outcomeMetric && checkIns.length > 0 && (
							<div className="space-y-3 lg:border-l lg:pl-8">
								<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2">
									<History className="h-4 w-4" />
									History
								</h3>
								<div className="space-y-0 relative">
									<div className="absolute left-[19px] top-2 bottom-2 w-px bg-border/50" />
									{checkIns.map((ci) => (
										<div
											key={ci.id}
											className="relative pl-8 py-2 group"
										>
											<div className="absolute left-[15px] top-[14px] w-2.5 h-2.5 rounded-full border-2 border-background bg-muted-foreground/30 group-hover:bg-primary transition-colors" />
											<div className="flex flex-col gap-0.5">
												<div className="flex items-center justify-between gap-4">
													<span className="text-sm font-medium tabular-nums">
														{ci.value} <span className="text-muted-foreground text-xs font-normal">{goal.outcomeUnit}</span>
													</span>
													<span className="text-xs text-muted-foreground">
														{format(new Date(ci.date), "MMM d")}
													</span>
												</div>
												{ci.notes && (
													<p className="text-xs text-muted-foreground line-clamp-2">
														{ci.notes}
													</p>
												)}
											</div>
										</div>
									))}
								</div>
							</div>
						)}
					</div>
				</div>
				
				{/* Footer Meta */}
				<div className="bg-muted/30 px-6 py-3 border-t text-[10px] text-muted-foreground font-medium uppercase tracking-wider flex justify-between">
					<span>ID: {goal.id.slice(0, 8)}</span>
					<span>Created {format(goal.createdAt, "PPP")}</span>
				</div>
			</DialogContent>
		</Dialog>
	);
}
