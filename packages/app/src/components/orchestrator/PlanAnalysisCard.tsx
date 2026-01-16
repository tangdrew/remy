/**
 * PlanAnalysisCard - Shows AI's analysis and proposed plan for a thread
 *
 * Displays:
 * - Confidence indicator (green/yellow/red)
 * - Plan steps as checklist
 * - Questions section
 * - Reply input for answering questions
 * - Approve/Reject/Edit actions
 */

import { AlertCircle, Check, CheckCircle2, Edit, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { generateId, triggerRun } from "@/lib/hub-client";
import { cn } from "@/lib/utils";
import { mutators, useZero } from "@/store/zero";
import type { ThreadPlan } from "@/types/thread";

interface PlanAnalysisCardProps {
	threadId: string;
	plan: ThreadPlan;
	onApprove: () => void;
	onReject: () => void;
	onEditPlan: () => void;
	onAnswerQuestions?: (answers: string) => void;
}

const confidenceConfig = {
	high: {
		color:
			"bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300",
		icon: CheckCircle2,
		label: "High Confidence",
	},
	medium: {
		color:
			"bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
		icon: AlertCircle,
		label: "Medium Confidence",
	},
	low: {
		color: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300",
		icon: AlertCircle,
		label: "Low Confidence",
	},
};

export function PlanAnalysisCard({
	threadId,
	plan,
	onApprove,
	onReject,
	onEditPlan,
	onAnswerQuestions,
}: PlanAnalysisCardProps) {
	const zero = useZero();
	const [questionAnswers, setQuestionAnswers] = useState("");
	const [isApproving, setIsApproving] = useState(false);
	const hasQuestions = plan.questions && plan.questions.length > 0;
	const confidenceInfo = confidenceConfig[plan.confidence];
	const ConfidenceIcon = confidenceInfo.icon;

	const handleApprove = async () => {
		if (isApproving) return;

		setIsApproving(true);
		try {
			if (hasQuestions && questionAnswers.trim() && onAnswerQuestions) {
				onAnswerQuestions(questionAnswers);
			}

			// Call the parent's onApprove (which calls the approvePlan Zero mutator)
			await onApprove();

			// After approval succeeds, trigger AI execution by creating messages
			const userMessageId = generateId("msg");
			const assistantMessageId = generateId("msg");
			const userPartId = generateId("part");
			const timestamp = Date.now();

			// Create a user message that instructs AI to execute the approved plan
			let userContent = "Execute the approved plan.";
			if (hasQuestions && questionAnswers.trim()) {
				userContent += `\n\nAdditional context from user:\n${questionAnswers}`;
			}

			// Create user message and assistant placeholder
			await zero.mutate(
				mutators.messages.send({
					threadId,
					content: userContent,
					userMessageId,
					assistantMessageId,
					userPartId,
					timestamp,
				}),
			);

			// Trigger the agent run
			await triggerRun(threadId, {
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
	};

	return (
		<Card className="border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20">
			<CardHeader>
				<div className="flex items-start justify-between gap-3">
					<div className="flex-1">
						<CardTitle className="text-lg">
							AI Analysis & Proposed Plan
						</CardTitle>
						<CardDescription className="mt-1">
							Review the plan and approve to start execution
						</CardDescription>
					</div>
					<Badge className={cn("shrink-0", confidenceInfo.color)}>
						<ConfidenceIcon className="h-3 w-3" />
						{confidenceInfo.label}
					</Badge>
				</div>
			</CardHeader>

			<CardContent className="space-y-4">
				{/* Plan Steps */}
				<div>
					<h4 className="text-sm font-semibold mb-3">Plan Steps</h4>
					<div className="space-y-2">
						{plan.steps.map((step, index) => (
							<div
								key={step.id}
								className="flex items-start gap-3 p-3 rounded-lg bg-background border"
							>
								<div className="flex items-center justify-center w-5 h-5 rounded-full border-2 border-muted-foreground/30 text-xs text-muted-foreground shrink-0 mt-0.5">
									{index + 1}
								</div>
								<div className="flex-1 min-w-0">
									<div className="font-medium text-sm">{step.title}</div>
									{step.description && (
										<div className="text-sm text-muted-foreground mt-1">
											{step.description}
										</div>
									)}
								</div>
								<div className="shrink-0">
									<Badge variant="outline" className="text-xs">
										{step.status === "pending" && "Pending"}
										{step.status === "running" && "Running"}
										{step.status === "completed" && "Done"}
										{step.status === "failed" && "Failed"}
									</Badge>
								</div>
							</div>
						))}
					</div>
				</div>

				{/* Questions Section */}
				{hasQuestions && plan.questions && (
					<div className="pt-2">
						<h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
							<AlertCircle className="h-4 w-4 text-orange-600" />
							Questions Before Starting
						</h4>
						<div className="space-y-2 mb-3">
							{plan.questions.map((question) => (
								<div
									key={question}
									className="p-2 rounded bg-orange-50/50 dark:bg-orange-950/20 text-sm border border-orange-200 dark:border-orange-800"
								>
									<span className="font-medium text-orange-700 dark:text-orange-300">
										• {question}
									</span>
								</div>
							))}
						</div>
						<Textarea
							placeholder="Answer questions or provide additional context..."
							value={questionAnswers}
							onChange={(e) => setQuestionAnswers(e.target.value)}
							className="min-h-[80px]"
						/>
					</div>
				)}
			</CardContent>

			<CardFooter className="flex items-center justify-between gap-2 border-t pt-4">
				<Button variant="outline" onClick={onEditPlan} className="gap-2">
					<Edit className="h-4 w-4" />
					Edit Plan
				</Button>
				<div className="flex gap-2">
					<Button
						variant="outline"
						onClick={onReject}
						className="gap-2"
						disabled={isApproving}
					>
						<X className="h-4 w-4" />
						Reject
					</Button>
					<Button
						onClick={handleApprove}
						className="gap-2"
						disabled={isApproving}
					>
						<Check className="h-4 w-4" />
						{isApproving ? "Starting..." : "Approve & Start"}
					</Button>
				</div>
			</CardFooter>
		</Card>
	);
}
