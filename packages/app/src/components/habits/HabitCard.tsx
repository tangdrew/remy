/**
 * HabitCard - Individual habit display with check-in functionality
 */

import { useState } from "react";
import type { Habit, HabitEntry } from "../../types/habit";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader } from "../ui/card";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";

interface HabitCardProps {
	habit: Habit;
	entry?: HabitEntry;
	streak: number;
	onCheckIn: (completed: boolean | number) => void;
	onClick?: () => void;
}

export function HabitCard({
	habit,
	entry,
	streak,
	onCheckIn,
	onClick,
}: HabitCardProps) {
	const [quantityValue, setQuantityValue] = useState<string>(
		entry && typeof entry.completed === "number" ? String(entry.completed) : "",
	);

	const handleBooleanChange = (checked: boolean) => {
		onCheckIn(checked);
	};

	const handleQuantitySubmit = () => {
		const value = Number.parseInt(quantityValue, 10);
		if (!Number.isNaN(value) && value >= 0) {
			onCheckIn(value);
		}
	};

	const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter") {
			handleQuantitySubmit();
		}
	};

	const isCompleted = entry
		? typeof entry.completed === "boolean"
			? entry.completed
			: entry.completed > 0
		: false;

	return (
		<Card
			className="cursor-pointer hover:shadow-md transition-shadow"
			onClick={onClick}
		>
			<CardHeader className="pb-3">
				<div className="flex items-center justify-between">
					<h3 className="font-semibold text-lg">{habit.name}</h3>
					{streak > 0 && (
						<Badge variant="secondary" className="flex items-center gap-1">
							🔥 {streak}
						</Badge>
					)}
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
							/>
							<label
								htmlFor={`habit-${habit.id}`}
								className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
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
								onKeyPress={handleKeyPress}
								className="w-24"
								min="0"
							/>
							<span className="text-sm text-muted-foreground">
								{habit.unit || "units"}
								{habit.target && ` / ${habit.target} goal`}
							</span>
							<Button
								size="sm"
								onClick={handleQuantitySubmit}
								disabled={!quantityValue || Number.isNaN(Number(quantityValue))}
							>
								Log
							</Button>
						</div>
					)}
				</div>
			</CardContent>
		</Card>
	);
}
