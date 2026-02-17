/**
 * GoalCard - Individual goal display with progress and actions
 */

import { differenceInDays } from "date-fns";
import {
	ArchiveIcon,
	MoreVerticalIcon,
	PencilIcon,
	Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import type { GoalCheckIn, GoalProgress } from "../../types/goal";
import type { Goal } from "../../types/goal";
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

	return (
		<>
			<Card
				className="cursor-pointer hover:shadow-md transition-shadow"
				onClick={onClick}
			>
				<CardHeader className="pb-3">
					<div className="flex items-center justify-between">
						<div className="flex items-center gap-2 min-w-0">
							<h3 className="font-semibold text-lg truncate">{goal.name}</h3>
							{goal.category && (
								<Badge
									variant="secondary"
									className={`text-xs shrink-0 ${categoryColors[goal.category] || ""}`}
								>
									{goal.category}
								</Badge>
							)}
						</div>
						{(onEdit || onDelete || onArchive) && (
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button
										variant="ghost"
										size="sm"
										className="h-8 w-8 p-0 shrink-0"
										onClick={(e) => e.stopPropagation()}
									>
										<MoreVerticalIcon className="h-4 w-4" />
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
				</CardHeader>
				<CardContent className="space-y-3">
					{/* Identity statement */}
					{goal.identityStatement && (
						<p className="text-sm text-muted-foreground italic truncate">
							{goal.identityStatement}
						</p>
					)}

					{/* Progress bar */}
					{progress && progress.habits.length > 0 && (
						<div className="space-y-1">
							<div className="flex justify-between text-xs text-muted-foreground">
								<span>Habit consistency</span>
								<span className="font-medium">
									{progress.overallPercentage}%
								</span>
							</div>
							<Progress value={progress.overallPercentage} className="h-1.5" />
						</div>
					)}

					{/* Outcome metric */}
					{goal.outcomeMetric && latestCheckIn && (
						<div className="text-sm">
							<span className="text-muted-foreground">
								{goal.outcomeMetric}:{" "}
							</span>
							<span className="font-medium">
								{latestCheckIn.value}
								{goal.outcomeUnit}
							</span>
							{goal.outcomeTarget && (
								<span className="text-muted-foreground">
									{" "}
									→ {goal.outcomeTarget}
									{goal.outcomeUnit}
								</span>
							)}
						</div>
					)}

					{/* Target date countdown */}
					{daysLeft !== null && daysLeft > 0 && (
						<div className="text-xs text-muted-foreground">
							{daysLeft} days left
						</div>
					)}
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
