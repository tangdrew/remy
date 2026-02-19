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
			<DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto sm:rounded-xl p-0 gap-0">
				{/* Header */}
				<DialogHeader className="p-6 pb-4 border-b space-y-6">
					<div className="flex flex-col gap-4">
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
								<div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground bg-muted/30 px-2.5 py-1 rounded-full border border-border/50">
									<Target className="h-3.5 w-3.5" />
									Target: {format(goal.targetDate, "MMM d, yyyy")}
								</div>
							)}
						</div>
						
						<div className="space-y-4">
							<DialogTitle className="text-3xl sm:text-4xl font-bold leading-tight tracking-tight max-w-3xl">
								{goal.name}
							</DialogTitle>
							
							{/* Identity Statement */}
							{goal.identityStatement && (
								<div className="relative pl-4 border-l-2 border-primary/20 py-1 max-w-2xl">
									<p className="text-muted-foreground italic text-base sm:text-lg leading-relaxed">
										"{goal.identityStatement}"
									</p>
								</div>
							)}
						</div>
					</div>
				</DialogHeader>

				<div className="p-6 md:p-8 space-y-8">
					{/* Description */}
					{goal.description && (
						<div className="space-y-2 max-w-3xl">
							<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
								Why this matters
							</h3>
							<p className="text-sm sm:text-base leading-relaxed text-foreground/90">
								{goal.description}
							</p>
						</div>
					)}

					<div className="grid gap-8 lg:gap-12 lg:grid-cols-[1.5fr_1fr]">
						{/* Left Column: Outcome & Habits */}
						<div className="space-y-10">
							{/* Outcome Metric Section */}
							{goal.outcomeMetric && (
								<div className="space-y-4">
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
									
									<div className="bg-muted/30 border rounded-xl p-6 shadow-sm relative overflow-hidden group">
										<div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
											<Target className="h-32 w-32" />
										</div>
										<div className="relative z-10 space-y-2">
											<div className="text-sm font-medium text-muted-foreground">
												Current Status
											</div>
											<div className="flex items-baseline gap-3 flex-wrap">
												<span className="text-5xl font-bold tracking-tight tabular-nums">
													{checkIns.length > 0 ? checkIns[0].value : "—"}
												</span>
												<span className="text-xl font-medium text-muted-foreground">
													{goal.outcomeUnit}
												</span>
												{goal.outcomeTarget && (
													<div className="flex items-center gap-2 text-muted-foreground/60 text-sm ml-2 font-medium bg-background/50 px-2 py-1 rounded-md border border-border/50">
														<ArrowRight className="h-3.5 w-3.5" />
														<span>Target: {goal.outcomeTarget} {goal.outcomeUnit}</span>
													</div>
												)}
											</div>
											<div className="pt-2 text-xs text-muted-foreground font-medium flex items-center gap-2">
												<History className="h-3.5 w-3.5 opacity-50" />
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
							<div className="space-y-4">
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
									<div className="border border-dashed rounded-xl p-8 text-center space-y-3 bg-muted/10 py-12">
										<div className="mx-auto w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mb-2">
											<TrendingUp className="h-6 w-6 text-muted-foreground/50" />
										</div>
										<div className="space-y-1">
											<p className="font-medium text-sm">No habits linked yet</p>
											<p className="text-xs text-muted-foreground">Link habits to track your daily progress towards this goal.</p>
										</div>
										<Button size="sm" variant="outline" onClick={onLinkHabits} className="mt-2">
											Link your first habit
										</Button>
									</div>
								) : (
									<div className="grid gap-4 sm:grid-cols-2">
										{progress?.habits.map((hp) => (
											<div
												key={hp.habitId}
												className="group border rounded-lg p-4 space-y-3 bg-card hover:bg-accent/5 transition-all hover:shadow-sm hover:border-border/80"
											>
												<div className="flex items-start justify-between gap-3">
													<span className="text-sm font-medium line-clamp-2 leading-snug">{hp.habitName}</span>
													<div className="flex flex-col items-end gap-0.5 shrink-0">
														<div className="flex items-center gap-1.5 text-xs bg-muted/50 px-2 py-0.5 rounded-md font-medium tabular-nums">
															{hp.completed}/{hp.target}
															<span className="text-[10px] text-muted-foreground uppercase font-normal ml-0.5">/wk</span>
														</div>
													</div>
												</div>
												<div className="space-y-2 pt-1">
													<div className="flex justify-between text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
														<span>Consistency</span>
														<span className="tabular-nums">{hp.percentage}%</span>
													</div>
													<Progress 
														value={hp.percentage} 
														className="h-2 rounded-full bg-muted" 
														indicatorClassName={cn(
															"transition-all duration-500 rounded-full",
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
							<div className="space-y-4 lg:border-l lg:pl-10 h-fit lg:sticky lg:top-0">
								<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-2 pb-2 border-b lg:border-none">
									<History className="h-4 w-4" />
									History
								</h3>
								<div className="space-y-0 relative pl-2">
									<div className="absolute left-[21px] top-3 bottom-3 w-px bg-border/40" />
									{checkIns.map((ci) => (
										<div
											key={ci.id}
											className="relative pl-10 py-3 group first:pt-1"
										>
											<div className="absolute left-[17px] top-[18px] first:top-[6px] w-2.5 h-2.5 rounded-full border-2 border-background bg-muted-foreground/30 group-hover:bg-primary transition-colors z-10" />
											<div className="flex flex-col gap-1">
												<div className="flex items-center justify-between gap-4">
													<span className="text-base font-semibold tabular-nums">
														{ci.value} <span className="text-muted-foreground text-xs font-normal ml-0.5">{goal.outcomeUnit}</span>
													</span>
													<span className="text-xs text-muted-foreground font-medium">
														{format(new Date(ci.date), "MMM d")}
													</span>
												</div>
												{ci.notes && (
													<p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed bg-muted/20 p-2 rounded-md border border-transparent group-hover:border-border/50 transition-colors">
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
				<div className="bg-muted/30 px-6 py-4 border-t text-[10px] text-muted-foreground font-medium uppercase tracking-wider flex justify-between items-center">
					<span className="font-mono opacity-50">ID: {goal.id.slice(0, 8)}</span>
					<span>Created on {format(goal.createdAt, "MMMM do, yyyy")}</span>
				</div>
			</DialogContent>
		</Dialog>
	);
}
