/**
 * EditGoalDialog - Dialog for editing an existing goal
 */

import { format } from "date-fns";
import { useId, useState } from "react";
import type { Goal, GoalCategory } from "../../types/goal";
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

interface EditGoalDialogProps {
	goal: Goal;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onUpdateGoal: (
		goalId: string,
		updates: Partial<Omit<Goal, "id" | "createdAt" | "updatedAt">>,
	) => void;
}

const categories: { value: GoalCategory; label: string }[] = [
	{ value: "health", label: "Health" },
	{ value: "relationships", label: "Relationships" },
	{ value: "career", label: "Career" },
	{ value: "finances", label: "Finances" },
	{ value: "personal", label: "Personal" },
	{ value: "learning", label: "Learning" },
];

export function EditGoalDialog({
	goal,
	open,
	onOpenChange,
	onUpdateGoal,
}: EditGoalDialogProps) {
	const nameId = useId();
	const categoryId = useId();
	const identityId = useId();
	const descriptionId = useId();
	const metricId = useId();
	const targetId = useId();
	const unitId = useId();
	const dateId = useId();
	const colorId = useId();

	const [name, setName] = useState(goal.name);
	const [category, setCategory] = useState<GoalCategory | "">(
		goal.category || "",
	);
	const [identityStatement, setIdentityStatement] = useState(
		goal.identityStatement || "",
	);
	const [description, setDescription] = useState(goal.description || "");
	const [outcomeMetric, setOutcomeMetric] = useState(
		goal.outcomeMetric || "",
	);
	const [outcomeTarget, setOutcomeTarget] = useState(
		goal.outcomeTarget?.toString() || "",
	);
	const [outcomeUnit, setOutcomeUnit] = useState(goal.outcomeUnit || "");
	const [targetDate, setTargetDate] = useState(
		goal.targetDate ? format(goal.targetDate, "yyyy-MM-dd") : "",
	);
	const [color, setColor] = useState(goal.color || "#3b82f6");
	const [outcomeOpen, setOutcomeOpen] = useState(!!goal.outcomeMetric);

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (!name.trim()) return;

		onUpdateGoal(goal.id, {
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

		onOpenChange(false);
	};

	const handleCancel = () => {
		setName(goal.name);
		setCategory(goal.category || "");
		setIdentityStatement(goal.identityStatement || "");
		setDescription(goal.description || "");
		setOutcomeMetric(goal.outcomeMetric || "");
		setOutcomeTarget(goal.outcomeTarget?.toString() || "");
		setOutcomeUnit(goal.outcomeUnit || "");
		setTargetDate(
			goal.targetDate ? format(goal.targetDate, "yyyy-MM-dd") : "",
		);
		setColor(goal.color || "#3b82f6");
		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-md">
				<DialogHeader>
					<DialogTitle>Edit Goal</DialogTitle>
				</DialogHeader>

				<form onSubmit={handleSubmit} className="space-y-4">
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

					<div className="space-y-2">
						<Label htmlFor={identityId}>Identity Statement</Label>
						<Input
							id={identityId}
							value={identityStatement}
							onChange={(e) => setIdentityStatement(e.target.value)}
							placeholder="I am a person who..."
						/>
					</div>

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

					<div className="space-y-2">
						<Label htmlFor={dateId}>Target Date</Label>
						<Input
							id={dateId}
							type="date"
							value={targetDate}
							onChange={(e) => setTargetDate(e.target.value)}
						/>
					</div>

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
							Save Changes
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
