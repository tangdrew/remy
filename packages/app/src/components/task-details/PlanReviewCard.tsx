import {
	AlertCircle,
	CheckCircle,
	Loader2,
	Sparkles,
	XCircle,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { generateId, triggerRun } from "@/lib/hub-client";
import { cn } from "@/lib/utils";
import { mutators, useZero } from "@/store/zero";
import type { Thread } from "@/types/thread";

export interface PlanReviewCardProps {
	thread: Thread;
	onApprove: () => Promise<void>;
	onReject: () => Promise<void>;
	onViewThread?: () => void;
	className?: string;
}

export function PlanReviewCard({
	thread,
	onApprove,
	onReject,
	onViewThread,
	className,
}: PlanReviewCardProps) {
	const zero = useZero();
	const [isApproving, setIsApproving] = useState(false);
	const plan = thread.plan;

	if (!plan) {
		// Plan is still being generated
		return (
			<div className={cn("border rounded-lg p-4 bg-muted/30", className)}>
				<div className="flex items-center gap-3">
					<Loader2 className="h-5 w-5 text-primary animate-spin" />
					<div>
						<h3 className="font-medium text-sm">Generating plan...</h3>
						<p className="text-xs text-muted-foreground">
							AI is analyzing the task and creating an execution plan
						</p>
					</div>
				</div>
			</div>
		);
	}

	const confidenceColors = {
		high: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
		medium:
			"bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
		low: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
	};

	return (
		<div
			className={cn(
				"border rounded-xl bg-card shadow-sm overflow-hidden transition-all hover:shadow-md",
				className,
			)}
		>
			{/* Header */}
			<div className="px-4 py-3 border-b flex items-center justify-between bg-muted/30">
				<div className="flex items-center gap-3">
					<div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
						<Sparkles className="h-4 w-4 text-primary" />
					</div>
					<div>
						<div className="flex items-center gap-2">
							<h3 className="font-medium text-sm">Proposed Plan</h3>
							<Badge
								variant="outline"
								className={cn(
									"text-[10px] h-5 px-1.5",
									confidenceColors[plan.confidence],
								)}
							>
								{plan.confidence} confidence
							</Badge>
						</div>
						<p className="text-xs text-muted-foreground">
							Generated from thread{" "}
							<span className="font-medium text-foreground">
								{thread.title}
							</span>
						</p>
					</div>
				</div>
				{onViewThread && (
					<Button
						variant="ghost"
						size="sm"
						onClick={onViewThread}
						className="text-xs h-7"
					>
						View Thread
					</Button>
				)}
			</div>

			{/* Plan Steps */}
			<div className="px-4 py-3 space-y-3">
				{plan.steps.map((step, index) => (
					<div key={step.id} className="flex items-start gap-3 group">
						<span className="flex-shrink-0 w-6 h-6 rounded-full bg-muted border flex items-center justify-center text-xs font-medium text-muted-foreground group-hover:border-primary/50 group-hover:text-primary transition-colors">
							{index + 1}
						</span>
						<div className="flex-1 min-w-0 pt-0.5">
							<p className="text-sm font-medium leading-none mb-1.5">
								{step.title}
							</p>
							{step.description && (
								<p className="text-xs text-muted-foreground leading-relaxed">
									{step.description}
								</p>
							)}
						</div>
					</div>
				))}
			</div>

			{/* Questions from AI (if any) */}
			{plan.questions && plan.questions.length > 0 && (
				<div className="px-4 py-3 border-t bg-yellow-50/50 dark:bg-yellow-950/20">
					<div className="flex items-start gap-2">
						<AlertCircle className="h-4 w-4 text-yellow-600 flex-shrink-0 mt-0.5" />
						<div>
							<p className="text-xs font-medium text-yellow-700 dark:text-yellow-400 mb-1">
								AI has questions:
							</p>
							<ul className="text-xs text-yellow-600 dark:text-yellow-500 space-y-1 list-disc pl-4">
								{plan.questions.map((q, i) => (
									<li key={i}>{q}</li>
								))}
							</ul>
						</div>
					</div>
				</div>
			)}

			{/* Actions */}
			<div className="px-4 py-3 border-t bg-muted/10 flex items-center justify-end gap-2">
				<Button
					size="sm"
					variant="outline"
					onClick={onReject}
					className="h-8"
					disabled={isApproving}
				>
					<XCircle className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
					Reject
				</Button>
				<Button
					size="sm"
					onClick={handleApproveAndStart}
					className="h-8"
					disabled={isApproving}
				>
					{isApproving ? (
						<Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
					) : (
						<CheckCircle className="h-3.5 w-3.5 mr-1.5" />
					)}
					{isApproving ? "Starting..." : "Approve & Start"}
				</Button>
			</div>
		</div>
	);

	/**
	 * Handle approve and trigger AI execution
	 * 1. Call the approve mutator to update thread status
	 * 2. Create user message instructing AI to execute the plan
	 * 3. Trigger the agent run
	 */
	async function handleApproveAndStart() {
		if (isApproving) return;

		setIsApproving(true);
		try {
			// Call the parent's onApprove (updates thread status to 'active')
			await onApprove();

			// Create messages and trigger AI execution
			const userMessageId = generateId("msg");
			const assistantMessageId = generateId("msg");
			const userPartId = generateId("part");
			const timestamp = Date.now();

			const userContent = "Execute the approved plan.";

			// Create user message and assistant placeholder
			await zero.mutate(
				mutators.messages.send({
					threadId: thread.id,
					content: userContent,
					userMessageId,
					assistantMessageId,
					userPartId,
					timestamp,
				}),
			);

			// Trigger the agent run
			await triggerRun(thread.id, {
				assistantMessageId,
				userMessageId,
				userPartId,
				userContent,
				timestamp,
			});
		} catch (error) {
			console.error("Failed to approve plan and trigger execution:", error);
			// TODO: Show error to user
		} finally {
			setIsApproving(false);
		}
	}
}

