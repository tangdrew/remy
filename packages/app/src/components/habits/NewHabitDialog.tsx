/**
 * NewHabitDialog - Dialog for creating a new habit
 */

import { useId, useState } from "react";
import type { Goal } from "../../types/goal";
import type { HabitType } from "../../types/habit";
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

interface NewHabitDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreateHabit: (input: {
		name: string;
		description?: string;
		type: HabitType;
		target?: number;
		unit?: string;
		frequency?: string;
		color?: string;
		goalId?: string;
	}) => void;
	goals?: Goal[];
	defaultGoalId?: string;
}

export function NewHabitDialog({
	open,
	onOpenChange,
	onCreateHabit,
	goals,
	defaultGoalId,
}: NewHabitDialogProps) {
	// Generate unique IDs
	const nameId = useId();
	const descriptionId = useId();
	const booleanId = useId();
	const quantityId = useId();
	const targetId = useId();
	const unitId = useId();
	const frequencyId = useId();
	const colorId = useId();
	const goalId = useId();

	// Form state
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [trackingType, setTrackingType] = useState<HabitType>("boolean");
	const [targetValue, setTargetValue] = useState("");
	const [unit, setUnit] = useState("");
	const [frequency, setFrequency] = useState("daily");
	const [color, setColor] = useState("#3b82f6");
	const [selectedGoalId, setSelectedGoalId] = useState(defaultGoalId || "");

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();

		if (!name.trim()) {
			return;
		}

		onCreateHabit({
			name: name.trim(),
			description: description.trim() || undefined,
			type: trackingType,
			target:
				trackingType === "quantity"
					? Number(targetValue) || undefined
					: undefined,
			unit: trackingType === "quantity" ? unit.trim() || undefined : undefined,
			frequency,
			color,
			goalId: selectedGoalId || undefined,
		});

		// Reset form
		setName("");
		setDescription("");
		setTrackingType("boolean");
		setTargetValue("");
		setUnit("");
		setFrequency("daily");
		setColor("#3b82f6");
		setSelectedGoalId(defaultGoalId || "");

		onOpenChange(false);
	};

	const handleCancel = () => {
		// Reset form
		setName("");
		setDescription("");
		setTrackingType("boolean");
		setTargetValue("");
		setUnit("");
		setFrequency("daily");
		setColor("#3b82f6");
		setSelectedGoalId(defaultGoalId || "");

		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-md">
				<DialogHeader>
					<DialogTitle>Create New Habit</DialogTitle>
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
							<Label htmlFor={goalId}>Goal</Label>
							<Select value={selectedGoalId} onValueChange={setSelectedGoalId}>
								<SelectTrigger id={goalId} className="w-full">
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
							Create Habit
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
