/**
 * EditHabitDialog - Dialog for editing an existing habit
 */

import { useId, useState } from "react";
import type { Goal } from "../../types/goal";
import type { Habit, HabitType } from "../../types/habit";
import { Button } from "../ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../ui/select";
import { Textarea } from "../ui/textarea";

interface EditHabitDialogProps {
	habit: Habit;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onUpdateHabit: (
		habitId: string,
		updates: Partial<Omit<Habit, "id" | "createdAt">>,
	) => void;
	goals?: Goal[];
}

export function EditHabitDialog({
	habit,
	open,
	onOpenChange,
	onUpdateHabit,
	goals,
}: EditHabitDialogProps) {
	// Generate unique IDs
	const nameId = useId();
	const descriptionId = useId();
	const booleanId = useId();
	const quantityId = useId();
	const targetId = useId();
	const unitId = useId();
	const frequencyId = useId();
	const colorId = useId();
	const goalFieldId = useId();

	// Form state - pre-populated with habit data
	const [name, setName] = useState(habit.name);
	const [description, setDescription] = useState("");
	const [trackingType, setTrackingType] = useState<HabitType>(habit.type);
	const [targetValue, setTargetValue] = useState(
		habit.target?.toString() || "",
	);
	const [unit, setUnit] = useState(habit.unit || "");
	const [frequency, setFrequency] = useState("daily");
	const [color, setColor] = useState("#3b82f6");
	const [selectedGoalId, setSelectedGoalId] = useState(habit.goalId || "");

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();

		if (!name.trim()) {
			return;
		}

		const updates: Partial<Omit<Habit, "id" | "createdAt">> = {
			name: name.trim(),
			type: trackingType,
			goalId: selectedGoalId || undefined,
		};

		// Only include target and unit for quantity type
		if (trackingType === "quantity") {
			updates.target = targetValue ? Number(targetValue) : undefined;
			updates.unit = unit.trim() || undefined;
		} else {
			// Clear target and unit if switching to boolean
			updates.target = undefined;
			updates.unit = undefined;
		}

		onUpdateHabit(habit.id, updates);
		onOpenChange(false);
	};

	const handleCancel = () => {
		// Reset form to original values
		setName(habit.name);
		setTrackingType(habit.type);
		setTargetValue(habit.target?.toString() || "");
		setUnit(habit.unit || "");
		setSelectedGoalId(habit.goalId || "");

		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-md">
				<DialogHeader>
					<DialogTitle>Edit Habit</DialogTitle>
				</DialogHeader>

				<form onSubmit={handleSubmit} className="space-y-4">
					{/* Name */}
					<div className="space-y-2">
						<Label htmlFor={nameId}>
							Name <span className="text-destructive">*</span>
						</Label>
						<Input
							id={nameId}
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="e.g., Morning meditation"
							required
						/>
					</div>

					{/* Description */}
					<div className="space-y-2">
						<Label htmlFor={descriptionId}>Description</Label>
						<Textarea
							id={descriptionId}
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							placeholder="Optional: Add more details about this habit"
							rows={3}
						/>
					</div>

					{/* Tracking Type */}
					<div className="space-y-2">
						<Label>Tracking Type</Label>
						<RadioGroup
							value={trackingType}
							onValueChange={(value) => setTrackingType(value as HabitType)}
						>
							<div className="flex items-center space-x-2">
								<RadioGroupItem value="boolean" id={booleanId} />
								<Label
									htmlFor={booleanId}
									className="font-normal cursor-pointer"
								>
									Yes/No (Simple check-in)
								</Label>
							</div>
							<div className="flex items-center space-x-2">
								<RadioGroupItem value="quantity" id={quantityId} />
								<Label
									htmlFor={quantityId}
									className="font-normal cursor-pointer"
								>
									Quantity (Track a number)
								</Label>
							</div>
						</RadioGroup>
					</div>

					{/* Target Value and Unit (only for quantity type) */}
					{trackingType === "quantity" && (
						<div className="grid grid-cols-2 gap-4">
							<div className="space-y-2">
								<Label htmlFor={targetId}>Target Value</Label>
								<Input
									id={targetId}
									type="number"
									value={targetValue}
									onChange={(e) => setTargetValue(e.target.value)}
									placeholder="e.g., 30"
									min="0"
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor={unitId}>Unit</Label>
								<Input
									id={unitId}
									value={unit}
									onChange={(e) => setUnit(e.target.value)}
									placeholder="e.g., minutes"
								/>
							</div>
						</div>
					)}

					{/* Frequency */}
					<div className="space-y-2">
						<Label htmlFor={frequencyId}>Frequency</Label>
						<Select value={frequency} onValueChange={setFrequency}>
							<SelectTrigger id={frequencyId} className="w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="daily">Daily</SelectItem>
								<SelectItem value="weekly">Weekly</SelectItem>
								<SelectItem value="monthly">Monthly</SelectItem>
							</SelectContent>
						</Select>
					</div>

					{/* Goal (optional) */}
					{goals && goals.length > 0 && (
						<div className="space-y-2">
							<Label htmlFor={goalFieldId}>Goal</Label>
							<Select
								value={selectedGoalId}
								onValueChange={setSelectedGoalId}
							>
								<SelectTrigger id={goalFieldId} className="w-full">
									<SelectValue placeholder="None" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="">None</SelectItem>
									{goals
										.filter((g) => !g.archived)
										.map((g) => (
											<SelectItem key={g.id} value={g.id}>
												{g.name}
											</SelectItem>
										))}
								</SelectContent>
							</Select>
						</div>
					)}

					{/* Color Picker */}
					<div className="space-y-2">
						<Label htmlFor={colorId}>Color (Optional)</Label>
						<div className="flex items-center gap-3">
							<Input
								id={colorId}
								type="color"
								value={color}
								onChange={(e) => setColor(e.target.value)}
								className="w-16 h-9 cursor-pointer"
							/>
							<span className="text-sm text-muted-foreground">{color}</span>
						</div>
					</div>

					{/* Footer */}
					<DialogFooter>
						<Button type="button" variant="outline" onClick={handleCancel}>
							Cancel
						</Button>
						<Button type="submit" disabled={!name.trim()}>
							Save Changes
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
