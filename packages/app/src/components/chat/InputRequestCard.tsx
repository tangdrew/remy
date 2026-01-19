/**
 * InputRequestCard - Generative UI widget for request_user_input tool
 *
 * Renders as an interactive card within the message stream when the AI
 * needs user input. Parses questions from the tool result and provides
 * a form-like interface for responding.
 *
 * Features:
 * - Displays questions as a numbered list
 * - Provides a textarea for user response
 * - "Continue" button sends response and resumes thread
 * - Visual styling matches the conversation flow
 */

import { HelpCircle, MessageSquare } from "lucide-react";
import { memo, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface InputRequestCardProps {
	/** The reason/context from the tool result */
	reason: string;
	/** Optional questions array from tool result */
	questions?: string[];
	/** Whether this request is still active (thread is waiting) */
	isActive: boolean;
	/** Callback when user submits their response */
	onSubmit: (response: string) => void;
}

/**
 * Parse the reason string to extract questions if embedded
 * Format: "Main reason\n\nQuestions:\n1. Q1\n2. Q2"
 */
function parseReason(reason: string): {
	mainReason: string;
	questions: string[];
} {
	const questionsMarker = "\n\nQuestions:\n";
	const markerIndex = reason.indexOf(questionsMarker);

	if (markerIndex === -1) {
		// Check for numbered list pattern directly
		const lines = reason.split("\n").filter((l) => l.trim());
		const numberedPattern = /^\d+\.\s+/;
		const numberedLines = lines.filter((l) => numberedPattern.test(l.trim()));

		if (numberedLines.length >= 2 && numberedLines.length === lines.length) {
			return {
				mainReason: "Please provide the following information:",
				questions: numberedLines.map((l) =>
					l.replace(numberedPattern, "").trim(),
				),
			};
		}

		return { mainReason: reason, questions: [] };
	}

	const mainReason = reason.substring(0, markerIndex).trim();
	const questionsSection = reason.substring(
		markerIndex + questionsMarker.length,
	);
	const questions = questionsSection
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => /^\d+\.\s+/.test(line))
		.map((line) => line.replace(/^\d+\.\s+/, "").trim());

	return { mainReason, questions };
}

export const InputRequestCard = memo(function InputRequestCard({
	reason,
	questions: providedQuestions,
	isActive,
	onSubmit,
}: InputRequestCardProps) {
	const [response, setResponse] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);

	// Parse questions from reason if not provided directly
	const { mainReason, questions: parsedQuestions } = parseReason(reason);
	const questions = providedQuestions?.length
		? providedQuestions
		: parsedQuestions;

	const handleSubmit = useCallback(async () => {
		if (!response.trim() || isSubmitting) return;

		setIsSubmitting(true);
		try {
			await onSubmit(response.trim());
			setResponse("");
		} finally {
			setIsSubmitting(false);
		}
	}, [response, isSubmitting, onSubmit]);

	const handleKeyDown = useCallback(
		(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
			if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
				e.preventDefault();
				handleSubmit();
			}
		},
		[handleSubmit],
	);

	// If not active (thread resumed), show a compact completed state
	if (!isActive) {
		return (
			<div className="my-3 rounded-lg border border-muted bg-muted/30 p-3">
				<div className="flex items-center gap-2 text-sm text-muted-foreground">
					<HelpCircle className="h-4 w-4" />
					<span>Input requested: {mainReason}</span>
					<span className="ml-auto text-xs">Answered</span>
				</div>
			</div>
		);
	}

	return (
		<div className="my-3 rounded-xl border-2 border-orange-200 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20 overflow-hidden">
			{/* Header */}
			<div className="px-4 py-3 bg-orange-100/50 dark:bg-orange-900/30 border-b border-orange-200 dark:border-orange-800">
				<div className="flex items-center gap-2">
					<div className="flex-shrink-0 w-8 h-8 rounded-full bg-orange-200 dark:bg-orange-800 flex items-center justify-center">
						<HelpCircle className="h-4 w-4 text-orange-700 dark:text-orange-300" />
					</div>
					<div>
						<p className="text-sm font-medium text-orange-900 dark:text-orange-100">
							Remy needs your input
						</p>
						<p className="text-xs text-orange-700 dark:text-orange-300">
							Please answer to continue
						</p>
					</div>
				</div>
			</div>

			{/* Content */}
			<div className="px-4 py-3 space-y-3">
				{/* Main reason */}
				<p className="text-sm text-foreground/90">{mainReason}</p>

				{/* Questions list */}
				{questions.length > 0 && (
					<div className="space-y-2 pl-1">
						{questions.map((question, idx) => (
							<div
								key={question.slice(0, 40)}
								className="flex items-start gap-2 text-sm"
							>
								<span className="flex-shrink-0 w-5 h-5 rounded-full bg-orange-200 dark:bg-orange-800 flex items-center justify-center text-xs font-medium text-orange-800 dark:text-orange-200">
									{idx + 1}
								</span>
								<span className="text-foreground/80 pt-0.5">{question}</span>
							</div>
						))}
					</div>
				)}

				{/* Response input */}
				<div className="pt-2">
					<Textarea
						value={response}
						onChange={(e) => setResponse(e.target.value)}
						onKeyDown={handleKeyDown}
						placeholder="Type your response here..."
						className="min-h-[80px] resize-none bg-white dark:bg-background border-orange-200 dark:border-orange-800 focus:border-orange-400 dark:focus:border-orange-600"
						disabled={isSubmitting}
					/>
					<div className="flex items-center justify-between mt-2">
						<span className="text-xs text-muted-foreground">
							<kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded">
								⌘
							</kbd>
							{" + "}
							<kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-muted rounded">
								Enter
							</kbd>
							{" to send"}
						</span>
						<Button
							onClick={handleSubmit}
							disabled={!response.trim() || isSubmitting}
							size="sm"
							className="bg-orange-600 hover:bg-orange-700 text-white"
						>
							<MessageSquare className="h-3.5 w-3.5 mr-1.5" />
							{isSubmitting ? "Sending..." : "Continue"}
						</Button>
					</div>
				</div>
			</div>
		</div>
	);
});
