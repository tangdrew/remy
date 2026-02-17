/**
 * LinkHabitDialog - Dialog to link existing habits to a goal
 */

import { useState } from "react";
import type { Goal } from "../../types/goal";
import type { Habit } from "../../types/habit";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";

interface LinkHabitDialogProps {
	goal: Goal;
	habits: Habit[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onLinkHabits: (habitIds: string[]) => void;
	onUnlinkHabits: (habitIds: string[]) => void;
}

export function LinkHabitDialog({
	goal,
	habits,
	open,
	onOpenChange,
	onLinkHabits,
	onUnlinkHabits,
}: LinkHabitDialogProps) {
	// Show all non-archived habits
	const availableHabits = habits.filter((h) => !h.archived);

	// Track which habits are currently selected (linked to this goal)
	const initialLinked = new Set(
		availableHabits.filter((h) => h.goalId === goal.id).map((h) => h.id),
	);
	const [selected, setSelected] = useState<Set<string>>(initialLinked);

	const handleToggle = (habitId: string) => {
		setSelected((prev) => {
			const next = new Set(prev);
			if (next.has(habitId)) {
				next.delete(habitId);
			} else {
				next.add(habitId);
			}
			return next;
		});
	};

	const handleSave = () => {
		const toLink = [...selected].filter((id) => !initialLinked.has(id));
		const toUnlink = [...initialLinked].filter((id) => !selected.has(id));

		if (toLink.length > 0) onLinkHabits(toLink);
		if (toUnlink.length > 0) onUnlinkHabits(toUnlink);

		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-md">
				<DialogHeader>
					<DialogTitle>Link Habits to "{goal.name}"</DialogTitle>
				</DialogHeader>

				<div className="space-y-2 max-h-64 overflow-y-auto">
					{availableHabits.length === 0 ? (
						<p className="text-sm text-muted-foreground text-center py-4">
							No habits available. Create a habit first.
						</p>
					) : (
						availableHabits.map((habit) => {
							const isLinkedElsewhere =
								habit.goalId && habit.goalId !== goal.id;
							return (
								<label
									key={habit.id}
									className="flex items-center gap-3 p-2 rounded hover:bg-muted cursor-pointer"
								>
									<Checkbox
										checked={selected.has(habit.id)}
										onCheckedChange={() => handleToggle(habit.id)}
										disabled={!!isLinkedElsewhere}
									/>
									<span className="text-sm flex-1">{habit.name}</span>
									{isLinkedElsewhere && (
										<span className="text-xs text-muted-foreground">
											Linked to another goal
										</span>
									)}
								</label>
							);
						})
					)}
				</div>

				<DialogFooter>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					<Button onClick={handleSave}>Save</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
