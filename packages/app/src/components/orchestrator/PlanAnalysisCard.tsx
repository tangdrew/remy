/**
 * PlanAnalysisCard - Shows AI's analysis and proposed plan for a thread
 *
 * Displays:
 * - Plan as rendered markdown with GFM checkboxes
 * - Progress bar from parsed checkboxes
 * - Questions section detection
 * - Approve/Reject/Edit actions
 */

import { AlertCircle, Check, Edit, X } from "lucide-react";
import { useState } from "react";
import { Markdown } from "@/components/chat/Markdown";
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
import { getPlanMarkdown, hasQuestionsSection, parsePlanProgress } from "@/lib/plan-markdown";
import { mutators, useZero } from "@/store/zero";
import type { PlanData } from "@/types/thread";

interface PlanAnalysisCardProps {
	threadId: string;
	plan: PlanData;
	onApprove: () => void;
	onReject: () => void;
	onEditPlan: () => void;
	onAnswerQuestions?: (answers: string) => void;
}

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

	const planMarkdown = getPlanMarkdown(plan);
	const progress = parsePlanProgress(planMarkdown);
	const showQuestions = hasQuestionsSection(planMarkdown);

	const handleApprove = async () => {
		if (isApproving) return;

		setIsApproving(true);
		try {
			if (showQuestions && questionAnswers.trim() && onAnswerQuestions) {
				onAnswerQuestions(questionAnswers);
			}

			await onApprove();

			// After approval succeeds, trigger AI execution by creating messages
			const userMessageId = generateId("msg");
			const assistantMessageId = generateId("msg");
			const userPartId = generateId("part");
			const timestamp = Date.now();

			let userContent = "Execute the approved plan.";
			if (showQuestions && questionAnswers.trim()) {
				userContent += `\n\nAdditional context from user:\n${questionAnswers}`;
			}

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

			await triggerRun(threadId, {
				assistantMessageId,
				userMessageId,
				userPartId,
				userContent,
				timestamp,
			});
		} catch (error) {
			console.error("Failed to approve plan and trigger execution:", error);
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
					{progress.total > 0 && (
						<span className="text-xs text-muted-foreground shrink-0">
							{progress.completed}/{progress.total} steps
						</span>
					)}
				</div>
			</CardHeader>

			<CardContent className="space-y-4">
				{/* Plan rendered as markdown */}
				<div className="rounded-lg bg-background border p-4">
					<Markdown>{planMarkdown}</Markdown>
				</div>

				{/* Answer questions prompt */}
				{showQuestions && (
					<div className="pt-2">
						<h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
							<AlertCircle className="h-4 w-4 text-orange-600" />
							AI Has Questions
						</h4>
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
