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
	TrendingUpIcon,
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
import { Card, CardContent, CardFooter, CardHeader } from "../ui/card";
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
				<CardHeader className="pb-2 space-y-0">
					<div className="flex items-start justify-between gap-4">
						<div className="space-y-1.5 flex-1 min-w-0">
							{goal.category && (
								<Badge
									variant="outline"
									className={cn(
										"text-[10px] uppercase tracking-wider font-semibold border px-2 py-0.5 rounded-full transition-colors",
										categoryColors[goal.category] || "bg-muted text-muted-foreground"
									)}
								>
									{goal.category}
								</Badge>
							)}
							<h3 className="font-semibold text-lg leading-tight tracking-tight truncate pr-2">
								{goal.name}
							</h3>
						</div>

						{(onEdit || onDelete || onArchive) && (
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button
										variant="ghost"
										size="icon"
										className="h-8 w-8 -mr-2 text-muted-foreground/50 hover:text-foreground transition-colors opacity-0 group-hover:opacity-100"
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
						<p className="text-sm text-muted-foreground italic line-clamp-2 pt-1">
							"{goal.identityStatement}"
						</p>
					)}
				</CardHeader>

				<CardContent className="py-2 space-y-4 flex-1">
					<div className="space-y-4">
						{/* Outcome metric */}
						{goal.outcomeMetric && (
							<div className="bg-muted/30 rounded-lg p-3 border border-border/50">
								<div className="flex items-center gap-2 text-xs font-medium text-muted-foreground mb-1.5 uppercase tracking-wide">
									<TargetIcon className="h-3 w-3" />
									{goal.outcomeMetric}
								</div>
								<div className="flex items-baseline gap-1.5">
									<span className="text-2xl font-bold tabular-nums tracking-tight">
										{latestCheckIn ? latestCheckIn.value : "—"}
									</span>
									<span className="text-sm text-muted-foreground font-medium">
										/ {goal.outcomeTarget || "—"} {goal.outcomeUnit}
									</span>
								</div>
							</div>
						)}

						{/* Progress bar */}
						{progress && progress.habits.length > 0 && (
							<div className="space-y-2">
								<div className="flex justify-between items-center text-xs">
									<span className="flex items-center gap-1.5 text-muted-foreground font-medium">
										<TrendingUpIcon className="h-3.5 w-3.5" />
										Habit consistency
									</span>
									<span className="font-bold tabular-nums">
										{progress.overallPercentage}%
									</span>
								</div>
								<Progress 
									value={progress.overallPercentage} 
									className="h-2 rounded-full bg-muted" 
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
				</CardContent>

				<CardFooter className="pt-2 pb-4 text-xs text-muted-foreground border-t border-border/40 mt-2 bg-muted/10">
					{goal.targetDate && (
						<div className={cn(
							"flex items-center gap-1.5 font-medium",
							isOverdue ? "text-destructive" : isDueSoon ? "text-orange-500" : "text-muted-foreground"
						)}>
							<CalendarIcon className="h-3.5 w-3.5" />
							{isOverdue 
								? `Overdue by ${Math.abs(daysLeft!)} days` 
								: daysLeft === 0 
									? "Due today"
									: `${daysLeft} days left`
							}
						</div>
					)}
					{!goal.targetDate && (
						<div className="text-muted-foreground/50 italic">No due date</div>
					)}
				</CardFooter>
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
