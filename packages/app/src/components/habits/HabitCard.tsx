/**
 * HabitCard - Individual habit display with check-in functionality
 */

import {
	ArchiveIcon,
	MoreVerticalIcon,
	PencilIcon,
	Trash2Icon,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { Habit, HabitEntry } from "../../types/habit";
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
import { Checkbox } from "../ui/checkbox";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "../ui/dropdown-menu";
import { Input } from "../ui/input";

interface HabitCardProps {
	habit: Habit;
	entry?: HabitEntry;
	streak: number;
	goalName?: string;
	onCheckIn: (completed: boolean | number) => void;
	onClick?: () => void;
	onEdit?: (habit: Habit) => void;
	onDelete?: (habitId: string) => void;
	onArchive?: (habitId: string) => void;
}

export function HabitCard({
	habit,
	entry,
	streak,
	goalName,
	onCheckIn,
	onClick,
	onEdit,
	onDelete,
	onArchive,
}: HabitCardProps) {
	const [quantityValue, setQuantityValue] = useState<string>(
		entry && typeof entry.completed === "number" ? String(entry.completed) : "",
	);
	const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

	// Sync quantityValue when entry prop changes
	useEffect(() => {
		setQuantityValue(
			entry && typeof entry.completed === "number"
				? String(entry.completed)
				: "",
		);
	}, [entry]);

	const handleBooleanChange = (checked: boolean) => {
		onCheckIn(checked);
	};

	const handleQuantitySubmit = () => {
		const value = Number.parseInt(quantityValue, 10);
		if (!Number.isNaN(value) && value >= 0) {
			onCheckIn(value);
		}
	};

	const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter") {
			handleQuantitySubmit();
		}
	};

	const handleDelete = () => {
		onDelete?.(habit.id);
		setDeleteDialogOpen(false);
	};

	const handleArchive = () => {
		onArchive?.(habit.id);
	};

	const handleEdit = () => {
		onEdit?.(habit);
	};

	const isCompleted = entry
		? typeof entry.completed === "boolean"
			? entry.completed
			: entry.completed > 0
		: false;

	return (
		<>
			<Card
				className="cursor-pointer hover:shadow-md transition-shadow"
				onClick={onClick}
			>
				<CardHeader className="pb-3">
					<div className="flex items-center justify-between">
						<h3 className="font-semibold text-lg">{habit.name}</h3>
						<div className="flex items-center gap-2">
							{goalName && (
								<Badge
									variant="outline"
									className="text-xs"
								>
									{goalName}
								</Badge>
							)}
							{streak > 0 && (
								<Badge variant="secondary" className="flex items-center gap-1">
									🔥 {streak}
								</Badge>
							)}
							{(onEdit || onDelete || onArchive) && (
								<DropdownMenu>
									<DropdownMenuTrigger asChild>
										<Button
											variant="ghost"
											size="sm"
											className="h-8 w-8 p-0"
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
													handleEdit();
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
													handleArchive();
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
					</div>
				</CardHeader>
				<CardContent>
					<div className="flex items-center gap-3">
						{habit.type === "boolean" ? (
							<div className="flex items-center gap-2">
								<Checkbox
									id={`habit-${habit.id}`}
									checked={isCompleted}
									onCheckedChange={handleBooleanChange}
									onClick={(e) => e.stopPropagation()}
								/>
								<label
									htmlFor={`habit-${habit.id}`}
									className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
									onClick={(e) => e.stopPropagation()}
									onKeyDown={(e) => {
										if (e.key === "Enter" || e.key === " ") {
											e.stopPropagation();
										}
									}}
								>
									Complete for today
								</label>
							</div>
						) : (
							<div className="flex items-center gap-2 flex-1">
								<Input
									type="number"
									placeholder="0"
									value={quantityValue}
									onChange={(e) => setQuantityValue(e.target.value)}
									onKeyDown={handleKeyDown}
									onClick={(e) => e.stopPropagation()}
									className="w-24"
									min="0"
								/>
								<span className="text-sm text-muted-foreground">
									{habit.unit || "units"}
									{habit.target && ` / ${habit.target} goal`}
								</span>
								<Button
									size="sm"
									onClick={(e) => {
										e.stopPropagation();
										handleQuantitySubmit();
									}}
									disabled={
										!quantityValue || Number.isNaN(Number(quantityValue))
									}
								>
									Log
								</Button>
							</div>
						)}
					</div>
				</CardContent>
			</Card>

			{/* Delete Confirmation Dialog */}
			<AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
				<AlertDialogContent onClick={(e) => e.stopPropagation()}>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete Habit</AlertDialogTitle>
						<AlertDialogDescription>
							Are you sure you want to delete "{habit.name}"? This action cannot
							be undone. All related entries will also be deleted.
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
