/**
 * AssignToAIModal - Modal for assigning a task to AI
 *
 * Provides options for:
 * - Analyze first (AI proposes plan for approval) vs Start immediately
 * - Additional context input
 * - Include task description and linked notes
 */

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { mutators, useZero } from "@/store/zero";

interface AssignToAIModalProps {
	task: {
		id: string;
		title: string;
		description?: string;
	} | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function AssignToAIModal({
	task,
	open,
	onOpenChange,
}: AssignToAIModalProps) {
	const z = useZero();
	const [mode, setMode] = useState<"analyze" | "immediate" | "auto_approve">("analyze");
	const [context, setContext] = useState("");
	const [includeDescription, setIncludeDescription] = useState(true);
	const [includeNotes, setIncludeNotes] = useState(true);
	const [isSubmitting, setIsSubmitting] = useState(false);

	// Generate unique IDs for form elements
	const modeAnalyzeId = useId();
	const modeAutoApproveId = useId();
	const modeImmediateId = useId();
	const contextId = useId();
	const includeDescriptionId = useId();
	const includeNotesId = useId();

	if (!task) return null;

	const handleAssign = async () => {
		setIsSubmitting(true);
		try {
			// Generate unique thread ID
			const threadId = crypto.randomUUID();
			const timestamp = Date.now();

			// Call the assignToAI mutator to create the thread
			// The server-side mutator will automatically trigger plan generation
			// if mode is "analyze"
			await z.mutate(
				mutators.threads.assignToAI({
					id: threadId,
					taskId: task.id,
					title: task.title,
					context: context || undefined,
					mode,
					timestamp,
				}),
			);

			// Close modal on success
			onOpenChange(false);

			// Reset form
			setMode("analyze");
			setContext("");
			setIncludeDescription(true);
			setIncludeNotes(true);
		} catch (error) {
			console.error("Failed to assign task to AI:", error);
		} finally {
			setIsSubmitting(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl">
				<DialogHeader>
					<DialogTitle>Assign to AI</DialogTitle>
					<DialogDescription>
						Task:{" "}
						<span className="font-medium text-foreground">{task.title}</span>
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-6">
					{/* Mode selector */}
					<div className="space-y-3">
						<Label className="text-base">How should AI work on this?</Label>
						<RadioGroup
							value={mode}
							onValueChange={(v) => setMode(v as "analyze" | "immediate" | "auto_approve")}
						>
							<div className="flex items-start gap-3 rounded-lg border p-4 hover:bg-muted/50 transition-colors">
								<RadioGroupItem
									value="analyze"
									id={modeAnalyzeId}
									className="mt-0.5"
								/>
								<div className="flex-1 space-y-1">
									<Label
										htmlFor={modeAnalyzeId}
										className="cursor-pointer font-medium"
									>
										Analyze first (recommended)
									</Label>
									<p className="text-sm text-muted-foreground">
										AI proposes a plan for your approval before starting
									</p>
								</div>
							</div>

							<div className="flex items-start gap-3 rounded-lg border p-4 hover:bg-muted/50 transition-colors">
								<RadioGroupItem
									value="auto_approve"
									id={modeAutoApproveId}
									className="mt-0.5"
								/>
								<div className="flex-1 space-y-1">
									<Label
										htmlFor={modeAutoApproveId}
										className="cursor-pointer font-medium"
									>
										Analyze & auto-start
									</Label>
									<p className="text-sm text-muted-foreground">
										AI creates a plan and starts executing immediately without approval
									</p>
								</div>
							</div>

							<div className="flex items-start gap-3 rounded-lg border p-4 hover:bg-muted/50 transition-colors">
								<RadioGroupItem
									value="immediate"
									id={modeImmediateId}
									className="mt-0.5"
								/>
								<div className="flex-1 space-y-1">
									<Label
										htmlFor={modeImmediateId}
										className="cursor-pointer font-medium"
									>
										Start immediately
									</Label>
									<p className="text-sm text-muted-foreground">
										AI begins working without a plan, notifies when done or blocked
									</p>
								</div>
							</div>
						</RadioGroup>
					</div>

					{/* Context input */}
					<div className="space-y-2">
						<Label htmlFor={contextId}>Additional context (optional)</Label>
						<Textarea
							id={contextId}
							placeholder="Provide any additional instructions or context for the AI..."
							value={context}
							onChange={(e) => setContext(e.target.value)}
							rows={4}
						/>
					</div>

					{/* Options */}
					<div className="space-y-3">
						<div className="flex items-center gap-2">
							<Checkbox
								id={includeDescriptionId}
								checked={includeDescription}
								onCheckedChange={(checked) =>
									setIncludeDescription(checked === true)
								}
							/>
							<Label
								htmlFor={includeDescriptionId}
								className="cursor-pointer font-normal"
							>
								Include task description as context
							</Label>
						</div>

						<div className="flex items-center gap-2">
							<Checkbox
								id={includeNotesId}
								checked={includeNotes}
								onCheckedChange={(checked) => setIncludeNotes(checked === true)}
							/>
							<Label
								htmlFor={includeNotesId}
								className="cursor-pointer font-normal"
							>
								Include linked notes
							</Label>
						</div>
					</div>
				</div>

				<DialogFooter>
					<Button
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isSubmitting}
					>
						Cancel
					</Button>
					<Button onClick={handleAssign} disabled={isSubmitting}>
						{isSubmitting ? "Assigning..." : "Assign to AI"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
