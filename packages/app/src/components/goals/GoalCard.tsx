/**
 * GoalCard - Individual goal display with progress and actions
 */

import { differenceInDays, format } from "date-fns";
import {
	ArchiveIcon,
	CalendarIcon,
	MoreHorizontalIcon,
	PencilIcon,
	TargetIcon,
	Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import type { Goal, GoalCheckIn, GoalProgress } from "../../types/goal";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "../ui/alert-dialog";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader } from "../ui/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Progress } from "../ui/progress";
import { cn } from "@/lib/utils";

const categoryColors: Record<string, string> = {
	health: "bg-green-500/15 text-green-700 dark:text-green-400 hover:bg-green-500/25 border-green-200 dark:border-green-800",
	relationships:
		"bg-pink-500/15 text-pink-700 dark:text-pink-400 hover:bg-pink-500/25 border-pink-200 dark:border-pink-800",
	career: "bg-blue-500/15 text-blue-700 dark:text-blue-400 hover:bg-blue-500/25 border-blue-200 dark:border-blue-800",
	finances:
		"bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 hover:bg-yellow-500/25 border-yellow-200 dark:border-yellow-800",
	personal:
		"bg-purple-500/15 text-purple-700 dark:text-purple-400 hover:bg-purple-500/25 border-purple-200 dark:border-purple-800",
	learning:
		"bg-orange-500/15 text-orange-700 dark:text-orange-400 hover:bg-orange-500/25 border-orange-200 dark:border-orange-800",
};

interface GoalCardProps {
	goal: Goal;
	progress?: GoalProgress;
	latestCheckIn?: GoalCheckIn;
	onClick?: () => void;
	onEdit?: (goal: Goal) => void;
	onDelete?: (goalId: string) => void;
	onArchive?: (goalId: string) => void;
}

export function GoalCard({
	goal,
	progress,
	latestCheckIn,
	onClick,
	onEdit,
	onDelete,
	onArchive,
}: GoalCardProps) {
	const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

	const handleDelete = () => {
		onDelete?.(goal.id);
		setDeleteDialogOpen(false);
	};

	const daysLeft = goal.targetDate
		? differenceInDays(goal.targetDate, new Date())
		: null;

	const isOverdue = daysLeft !== null && daysLeft < 0;
	const isDueSoon = daysLeft !== null && daysLeft >= 0 && daysLeft <= 7;

	return (
		<>
			<Card
				className="group relative flex flex-col justify-between h-full cursor-pointer hover:shadow-md transition-all duration-200 border-border/50 hover:border-border/80 bg-card/50 hover:bg-card"
				onClick={onClick}
			>
				<CardHeader className="p-4 pb-2 space-y-3">
					<div className="flex items-start justify-between gap-3">
						<div className="space-y-1.5 flex-1 min-w-0">
							<div className="flex items-center gap-2 flex-wrap">
								{goal.category && (
									<Badge
										variant="outline"
										className={cn(
											"text-[10px] uppercase tracking-wider font-semibold border px-1.5 py-0 rounded transition-colors h-5",
											categoryColors[goal.category] || "bg-muted text-muted-foreground"
										)}
									>
										{goal.category}
									</Badge>
								)}
								{goal.targetDate && (
									<div className={cn(
										"flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded border bg-background/50",
										isOverdue ? "text-destructive border-destructive/20 bg-destructive/5" : 
										isDueSoon ? "text-orange-600 dark:text-orange-400 border-orange-200 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20" : 
										"text-muted-foreground border-transparent"
									)}>
										<CalendarIcon className="h-3 w-3" />
										{isOverdue 
											? `Overdue ${Math.abs(daysLeft!)}d` 
											: daysLeft === 0 
												? "Today"
												: `${daysLeft}d left`
										}
									</div>
								)}
							</div>
							<h3 className="font-semibold text-base leading-tight tracking-tight truncate pr-2">
								{goal.name}
							</h3>
						</div>

						{(onEdit || onDelete || onArchive) && (
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button
										variant="ghost"
										size="icon"
										className="h-7 w-7 -mt-1 -mr-2 text-muted-foreground/50 hover:text-foreground transition-colors opacity-0 group-hover:opacity-100"
										onClick={(e) => e.stopPropagation()}
									>
										<MoreHorizontalIcon className="h-4 w-4" />
										<span className="sr-only">Open menu</span>
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end">
									{onEdit && (
										<DropdownMenuItem
											onClick={(e) => {
												e.stopPropagation();
												onEdit(goal);
											}}
										>
											<PencilIcon className="mr-2 h-4 w-4" />
											Edit
										</DropdownMenuItem>
									)}
									{onArchive && (
										<DropdownMenuItem
											onClick={(e) => {
												e.stopPropagation();
												onArchive(goal.id);
											}}
										>
											<ArchiveIcon className="mr-2 h-4 w-4" />
											Archive
										</DropdownMenuItem>
									)}
									{onDelete && (
										<DropdownMenuItem
											variant="destructive"
											onClick={(e) => {
												e.stopPropagation();
												setDeleteDialogOpen(true);
											}}
										>
											<Trash2Icon className="mr-2 h-4 w-4" />
											Delete
										</DropdownMenuItem>
									)}
								</DropdownMenuContent>
							</DropdownMenu>
						)}
					</div>
					
					{/* Identity statement */}
					{goal.identityStatement && (
						<p className="text-xs text-muted-foreground italic line-clamp-2 leading-relaxed">
							"{goal.identityStatement}"
						</p>
					)}
				</CardHeader>

				<CardContent className="p-4 pt-0 space-y-4 flex-1 flex flex-col justify-end">
					<div className="space-y-3 pt-2">
						{/* Progress Section */}
						<div className="grid grid-cols-2 gap-3">
							{/* Outcome Metric */}
							{goal.outcomeMetric && (
								<div className="bg-muted/30 rounded-md p-2 border border-border/50">
									<div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground mb-1 uppercase tracking-wide truncate">
										<TargetIcon className="h-3 w-3 shrink-0" />
										<span className="truncate">{goal.outcomeMetric}</span>
									</div>
									<div className="flex items-baseline gap-1">
										<span className="text-lg font-bold tabular-nums tracking-tight leading-none">
											{latestCheckIn ? latestCheckIn.value : "—"}
										</span>
										<span className="text-[10px] text-muted-foreground font-medium truncate">
											{goal.outcomeUnit}
											{goal.outcomeTarget && <span className="opacity-70"> / {goal.outcomeTarget}</span>}
										</span>
									</div>
								</div>
							)}

							{/* Habit Consistency */}
							{progress && progress.habits.length > 0 && (
								<div className={cn(
									"bg-muted/30 rounded-md p-2 border border-border/50",
									!goal.outcomeMetric && "col-span-2"
								)}>
									<div className="flex items-center justify-between gap-2 mb-1.5">
										<span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">Consistency</span>
										<span className="text-[10px] font-bold tabular-nums">{progress.overallPercentage}%</span>
									</div>
									<Progress 
										value={progress.overallPercentage} 
										className="h-1.5 rounded-full bg-muted" 
										indicatorClassName={cn(
											"transition-all duration-500",
											progress.overallPercentage >= 80 ? "bg-green-500" :
											progress.overallPercentage >= 50 ? "bg-blue-500" :
											"bg-orange-500"
										)}
									/>
								</div>
							)}
						</div>
						
						{/* Linked Habits Mini-List */}
						{progress && progress.habits.length > 0 && (
							<div className="space-y-1.5 pt-1">
								{progress.habits.slice(0, 3).map(habit => (
									<div key={habit.habitId} className="flex items-center justify-between text-xs group/habit">
										<span className="text-muted-foreground truncate max-w-[70%] group-hover/habit:text-foreground transition-colors">
											{habit.habitName}
										</span>
										<div className="flex items-center gap-1.5">
											<div className="w-12 h-1 bg-muted rounded-full overflow-hidden">
												<div 
													className={cn("h-full transition-all", 
														habit.percentage >= 80 ? "bg-green-500/70" :
														habit.percentage >= 50 ? "bg-blue-500/70" :
														"bg-orange-500/70"
													)} 
													style={{ width: `${habit.percentage}%` }}
												/>
											</div>
										</div>
									</div>
								))}
								{progress.habits.length > 3 && (
									<div className="text-[10px] text-muted-foreground text-right">
										+{progress.habits.length - 3} more habits
									</div>
								)}
							</div>
						)}
					</div>
				</CardContent>
			</Card>

			{/* Delete Confirmation Dialog */}
			<AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
				<AlertDialogContent onClick={(e) => e.stopPropagation()}>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete Goal</AlertDialogTitle>
						<AlertDialogDescription>
							Are you sure you want to delete "{goal.name}"? This action cannot
							be undone. All related check-ins will also be deleted.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleDelete}
							className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
						>
							Delete
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
