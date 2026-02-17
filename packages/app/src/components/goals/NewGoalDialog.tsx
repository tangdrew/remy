/**
 * NewGoalDialog - Dialog for creating a new goal
 */

import { useId, useState } from "react";
import type { GoalCategory } from "../../types/goal";
import { Button } from "../ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../ui/collapsible";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../ui/select";
import { Textarea } from "../ui/textarea";

interface NewGoalDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreateGoal: (input: {
		name: string;
		description?: string;
		identityStatement?: string;
		category?: GoalCategory;
		outcomeMetric?: string;
		outcomeTarget?: number;
		outcomeUnit?: string;
		targetDate?: Date;
		color?: string;
	}) => void;
}

const categories: { value: GoalCategory; label: string }[] = [
	{ value: "health", label: "Health" },
	{ value: "relationships", label: "Relationships" },
	{ value: "career", label: "Career" },
	{ value: "finances", label: "Finances" },
	{ value: "personal", label: "Personal" },
	{ value: "learning", label: "Learning" },
];

export function NewGoalDialog({
	open,
	onOpenChange,
	onCreateGoal,
}: NewGoalDialogProps) {
	const nameId = useId();
	const categoryId = useId();
	const identityId = useId();
	const descriptionId = useId();
	const metricId = useId();
	const targetId = useId();
	const unitId = useId();
	const dateId = useId();
	const colorId = useId();

	const [name, setName] = useState("");
	const [category, setCategory] = useState<GoalCategory | "">("");
	const [identityStatement, setIdentityStatement] = useState("");
	const [description, setDescription] = useState("");
	const [outcomeMetric, setOutcomeMetric] = useState("");
	const [outcomeTarget, setOutcomeTarget] = useState("");
	const [outcomeUnit, setOutcomeUnit] = useState("");
	const [targetDate, setTargetDate] = useState("");
	const [color, setColor] = useState("#3b82f6");
	const [outcomeOpen, setOutcomeOpen] = useState(false);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!name.trim()) return;

		onCreateGoal({
			name: name.trim(),
			description: description.trim() || undefined,
			identityStatement: identityStatement.trim() || undefined,
			category: category || undefined,
			outcomeMetric: outcomeMetric.trim() || undefined,
			outcomeTarget: outcomeTarget ? Number(outcomeTarget) : undefined,
			outcomeUnit: outcomeUnit.trim() || undefined,
			targetDate: targetDate ? new Date(targetDate) : undefined,
			color: color !== "#3b82f6" ? color : undefined,
		});

		resetForm();
		onOpenChange(false);
	};

	const resetForm = () => {
		setName("");
		setCategory("");
		setIdentityStatement("");
		setDescription("");
		setOutcomeMetric("");
		setOutcomeTarget("");
		setOutcomeUnit("");
		setTargetDate("");
		setColor("#3b82f6");
		setOutcomeOpen(false);
	};

	const handleCancel = () => {
		resetForm();
		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-md">
				<DialogHeader>
					<DialogTitle>Create New Goal</DialogTitle>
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
							placeholder="e.g., Get to 13% body fat"
							required
						/>
					</div>

					{/* Category */}
					<div className="space-y-2">
						<Label htmlFor={categoryId}>Category</Label>
						<Select
							value={category}
							onValueChange={(v) => setCategory(v as GoalCategory)}
						>
							<SelectTrigger id={categoryId} className="w-full">
								<SelectValue placeholder="Select a category" />
							</SelectTrigger>
							<SelectContent>
								{categories.map((c) => (
									<SelectItem key={c.value} value={c.value}>
										{c.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					{/* Identity Statement */}
					<div className="space-y-2">
						<Label htmlFor={identityId}>Identity Statement</Label>
						<Input
							id={identityId}
							value={identityStatement}
							onChange={(e) => setIdentityStatement(e.target.value)}
							placeholder="I am a person who..."
						/>
					</div>

					{/* Description */}
					<div className="space-y-2">
						<Label htmlFor={descriptionId}>Description</Label>
						<Textarea
							id={descriptionId}
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							placeholder="Why this goal matters to you"
							rows={2}
						/>
					</div>

					{/* Outcome Tracking (collapsible) */}
					<Collapsible open={outcomeOpen} onOpenChange={setOutcomeOpen}>
						<CollapsibleTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								className="w-full justify-start text-sm text-muted-foreground"
							>
								{outcomeOpen ? "▾" : "▸"} Outcome Tracking
							</Button>
						</CollapsibleTrigger>
						<CollapsibleContent className="space-y-3 pt-2">
							<div className="space-y-2">
								<Label htmlFor={metricId}>Metric Name</Label>
								<Input
									id={metricId}
									value={outcomeMetric}
									onChange={(e) => setOutcomeMetric(e.target.value)}
									placeholder="e.g., Body fat percentage"
								/>
							</div>
							<div className="grid grid-cols-2 gap-4">
								<div className="space-y-2">
									<Label htmlFor={targetId}>Target Value</Label>
									<Input
										id={targetId}
										type="number"
										value={outcomeTarget}
										onChange={(e) => setOutcomeTarget(e.target.value)}
										placeholder="e.g., 13"
										step="any"
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor={unitId}>Unit</Label>
									<Input
										id={unitId}
										value={outcomeUnit}
										onChange={(e) => setOutcomeUnit(e.target.value)}
										placeholder="e.g., %"
									/>
								</div>
							</div>
						</CollapsibleContent>
					</Collapsible>

					{/* Target Date */}
					<div className="space-y-2">
						<Label htmlFor={dateId}>Target Date</Label>
						<Input
							id={dateId}
							type="date"
							value={targetDate}
							onChange={(e) => setTargetDate(e.target.value)}
						/>
					</div>

					{/* Color */}
					<div className="space-y-2">
						<Label htmlFor={colorId}>Color</Label>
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

					<DialogFooter>
						<Button type="button" variant="outline" onClick={handleCancel}>
							Cancel
						</Button>
						<Button type="submit" disabled={!name.trim()}>
							Create Goal
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
