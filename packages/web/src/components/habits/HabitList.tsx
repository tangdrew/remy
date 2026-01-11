/**
 * HabitList Component
 * Displays list of habits with quick check-in for today
 */

import type { Habit } from "@remy/core/types/habit";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Circle, Plus, Target } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { upsertHabitEntry } from "@/lib/zero-mutations";
import { useHabitEntryByDate } from "@/store";
import { useZero } from "@/store/zero";

interface HabitListProps {
	habits: Habit[];
}

export function HabitList({ habits }: HabitListProps) {
	// Get today's date in YYYY-MM-DD format
	const today = new Date().toISOString().split("T")[0];

	if (habits.length === 0) {
		return (
			<div className="flex flex-col items-center justify-center py-16 gap-4">
				<p className="text-muted-foreground">No habits yet</p>
				<Button asChild>
					<Link to="/habits/new">
						<Plus className="w-4 h-4 mr-2" />
						Create Habit
					</Link>
				</Button>
			</div>
		);
	}

	return (
		<div className="flex flex-col gap-4">
			<div className="flex justify-end">
				<Button asChild>
					<Link to="/habits/new">
						<Plus className="w-4 h-4 mr-2" />
						New Habit
					</Link>
				</Button>
			</div>

			{/* Today's Progress Summary */}
			<TodaysSummary habits={habits} today={today} />

			<div className="grid gap-3">
				{habits.map((habit) => (
					<HabitListItem key={habit.id} habit={habit} today={today} />
				))}
			</div>
		</div>
	);
}

interface TodaysSummaryProps {
	habits: Habit[];
	today: string;
}

/**
 * Today's Progress Summary Card
 * Shows active habit count and today's date
 * Note: Detailed completion stats would require querying all entries,
 * which violates React's rules of hooks. For now, we show total habits.
 */
function TodaysSummary({ habits, today }: TodaysSummaryProps) {
	const total = habits.length;

	return (
		<Card className="p-4 bg-gradient-to-br from-primary/5 to-primary/10 border-primary/20">
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-3">
					<div className="p-2 bg-background rounded-lg">
						<Target className="w-5 h-5 text-primary" />
					</div>
					<div>
						<h3 className="font-semibold">Active Habits</h3>
						<p className="text-sm text-muted-foreground">
							{new Date(today).toLocaleDateString("en-US", {
								weekday: "long",
								month: "short",
								day: "numeric",
							})}
						</p>
					</div>
				</div>
				<div className="text-right">
					<div className="text-3xl font-bold text-primary">{total}</div>
					<div className="text-xs text-muted-foreground">to track</div>
				</div>
			</div>
		</Card>
	);
}

interface HabitListItemProps {
	habit: Habit;
	today: string;
}

function HabitListItem({ habit, today }: HabitListItemProps) {
	const zero = useZero();
	const entry = useHabitEntryByDate(habit.id, today);
	const [isUpdating, setIsUpdating] = useState(false);
	const [numericValue, setNumericValue] = useState<number | "">(
		habit.trackingType === "numeric" && entry?.value != null ? entry.value : "",
	);

	useEffect(() => {
		if (habit.trackingType !== "numeric") return;
		setNumericValue(entry?.value != null ? entry.value : "");
	}, [entry?.value, habit.trackingType]);

	const isCompleted = entry?.completed ?? false;

	const handleToggle = async () => {
		setIsUpdating(true);
		try {
			await upsertHabitEntry(zero, habit.id, today, !isCompleted);
		} catch (error) {
			console.error("Failed to update habit entry:", error);
		} finally {
			setIsUpdating(false);
		}
	};

	const handleNumericSave = async () => {
		if (numericValue === "") {
			return;
		}

		setIsUpdating(true);
		try {
			const value = Number(numericValue);
			const meetsTarget = habit.targetValue
				? value >= habit.targetValue
				: value > 0;
			await upsertHabitEntry(zero, habit.id, today, meetsTarget, value);
		} catch (error) {
			console.error("Failed to update habit entry:", error);
		} finally {
			setIsUpdating(false);
		}
	};

	return (
		<Card className="p-4 transition-shadow hover:shadow-sm">
			<div className="flex items-start gap-3">
				{habit.trackingType === "boolean" ? (
					<button
						type="button"
						onClick={handleToggle}
						disabled={isUpdating}
						className="shrink-0 transition-opacity hover:opacity-70 disabled:opacity-50"
						aria-label={isCompleted ? "Mark incomplete" : "Mark complete"}
					>
						{isCompleted ? (
							<CheckCircle2 className="w-6 h-6 text-green-500" />
						) : (
							<Circle className="w-6 h-6 text-muted-foreground" />
						)}
					</button>
				) : (
					<div className="flex flex-col items-center gap-2">
						<Input
							type="number"
							step="0.1"
							value={numericValue}
							onChange={(event) =>
								setNumericValue(
									event.target.value === "" ? "" : Number(event.target.value),
								)
							}
							placeholder={habit.targetValue?.toString() ?? "0"}
							className="h-9 w-24 text-sm"
						/>
						<Button
							size="sm"
							variant="outline"
							onClick={handleNumericSave}
							disabled={isUpdating || numericValue === ""}
						>
							Log
						</Button>
					</div>
				)}

				<Link
					to="/habits/$id"
					params={{ id: habit.id }}
					className="flex-1 hover:opacity-70 transition-opacity"
				>
					<div className="flex flex-col gap-1">
						<h3 className="font-medium">{habit.name}</h3>
						{habit.description && (
							<p className="text-sm text-muted-foreground line-clamp-1">
								{habit.description}
							</p>
						)}
						<p className="text-xs text-muted-foreground">
							{habit.frequency.type === "daily"
								? "Daily"
								: `${habit.frequency.count}x per ${habit.frequency.period}`}
						</p>
						{habit.trackingType === "numeric" && habit.targetValue != null && (
							<p className="text-xs text-muted-foreground">
								Target: {habit.targetValue} {habit.unit ?? "units"}
							</p>
						)}
					</div>
				</Link>
			</div>
		</Card>
	);
}
