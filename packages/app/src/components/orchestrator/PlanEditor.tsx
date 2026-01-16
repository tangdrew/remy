/**
 * PlanEditor - Modal for editing AI's proposed execution plan
 */

import { ChevronDown, ChevronUp, Plus, X } from "lucide-react";
import { useState } from "react";
import type { ThreadPlan, ThreadPlanStep } from "@/types/thread";
import { Button } from "../ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";

interface PlanEditorProps {
	plan: ThreadPlan;
	onSave: (plan: ThreadPlan) => void;
	onCancel: () => void;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function PlanEditor({
	plan,
	onSave,
	onCancel,
	open,
	onOpenChange,
}: PlanEditorProps) {
	const [steps, setSteps] = useState<ThreadPlanStep[]>(plan.steps);

	const handleStepTitleChange = (index: number, newTitle: string) => {
		const updatedSteps = [...steps];
		updatedSteps[index] = { ...updatedSteps[index], title: newTitle };
		setSteps(updatedSteps);
	};

	const handleMoveUp = (index: number) => {
		if (index === 0) return;
		const updatedSteps = [...steps];
		[updatedSteps[index - 1], updatedSteps[index]] = [
			updatedSteps[index],
			updatedSteps[index - 1],
		];
		setSteps(updatedSteps);
	};

	const handleMoveDown = (index: number) => {
		if (index === steps.length - 1) return;
		const updatedSteps = [...steps];
		[updatedSteps[index], updatedSteps[index + 1]] = [
			updatedSteps[index + 1],
			updatedSteps[index],
		];
		setSteps(updatedSteps);
	};

	const handleRemoveStep = (index: number) => {
		const updatedSteps = steps.filter((_, i) => i !== index);
		setSteps(updatedSteps);
	};

	const handleAddStep = () => {
		const newStep: ThreadPlanStep = {
			id: crypto.randomUUID(),
			title: "New step",
			status: "pending",
		};
		setSteps([...steps, newStep]);
	};

	const handleSave = () => {
		const updatedPlan: ThreadPlan = {
			...plan,
			steps,
		};
		onSave(updatedPlan);
		onOpenChange(false);
	};

	const handleCancel = () => {
		// Reset steps to original plan
		setSteps(plan.steps);
		onCancel();
		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>Edit Execution Plan</DialogTitle>
				</DialogHeader>

				<div className="space-y-3">
					{steps.map((step, index) => (
						<div
							key={step.id}
							className="flex items-center gap-2 p-3 border rounded-md bg-muted/30"
						>
							<div className="flex flex-col gap-1">
								<Button
									variant="ghost"
									size="icon-sm"
									onClick={() => handleMoveUp(index)}
									disabled={index === 0}
									className="h-5 w-5"
								>
									<ChevronUp className="size-3" />
								</Button>
								<Button
									variant="ghost"
									size="icon-sm"
									onClick={() => handleMoveDown(index)}
									disabled={index === steps.length - 1}
									className="h-5 w-5"
								>
									<ChevronDown className="size-3" />
								</Button>
							</div>

							<div className="flex-1 min-w-0">
								<Input
									value={step.title}
									onChange={(e) => handleStepTitleChange(index, e.target.value)}
									placeholder="Step title"
									className="w-full"
								/>
							</div>

							<Button
								variant="ghost"
								size="icon-sm"
								onClick={() => handleRemoveStep(index)}
								className="text-destructive hover:text-destructive"
							>
								<X className="size-4" />
							</Button>
						</div>
					))}

					<Button
						variant="outline"
						size="sm"
						onClick={handleAddStep}
						className="w-full"
					>
						<Plus className="size-4" />
						Add Step
					</Button>
				</div>

				<DialogFooter>
					<Button variant="outline" onClick={handleCancel}>
						Cancel
					</Button>
					<Button onClick={handleSave}>Save Plan</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
