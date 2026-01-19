/**
 * AskUserQuestionCard - Generative UI widget for Claude Code's AskUserQuestion tool
 *
 * Renders structured multiple-choice questions from the Claude Code SDK's
 * AskUserQuestion tool. Each question has options with labels and descriptions.
 *
 * Features:
 * - Renders 1-4 questions with selectable options
 * - Supports single-select and multi-select modes
 * - Allows custom "Other" text input
 * - Sends structured answers back to continue the thread
 */

import { CheckCircle2, Circle, HelpCircle, MessageSquare } from "lucide-react";
import { memo, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface QuestionOption {
	label: string;
	description: string;
}

interface Question {
	question: string;
	header: string;
	options: QuestionOption[];
	multiSelect?: boolean;
}

interface AskUserQuestionCardProps {
	/** The questions from AskUserQuestion tool arguments */
	questions: Question[];
	/** Whether this request is still active (thread is waiting) */
	isActive: boolean;
	/** Callback when user submits their answers */
	onSubmit: (answers: string) => void;
}

export const AskUserQuestionCard = memo(function AskUserQuestionCard({
	questions,
	isActive,
	onSubmit,
}: AskUserQuestionCardProps) {
	// Track selected options for each question
	// Format: { questionIndex: selectedLabels[] }
	const [selections, setSelections] = useState<Record<number, string[]>>({});
	// Track custom "Other" text for each question
	const [otherText, setOtherText] = useState<Record<number, string>>({});
	const [isSubmitting, setIsSubmitting] = useState(false);

	const toggleSelection = useCallback(
		(questionIndex: number, label: string, isMultiSelect: boolean) => {
			setSelections((prev) => {
				const current = prev[questionIndex] || [];

				if (label === "__other__") {
					// Toggle "Other" option
					if (current.includes("__other__")) {
						return {
							...prev,
							[questionIndex]: current.filter((l) => l !== "__other__"),
						};
					}
					if (isMultiSelect) {
						return { ...prev, [questionIndex]: [...current, "__other__"] };
					}
					return { ...prev, [questionIndex]: ["__other__"] };
				}

				if (isMultiSelect) {
					// Multi-select: toggle the option
					if (current.includes(label)) {
						return {
							...prev,
							[questionIndex]: current.filter((l) => l !== label),
						};
					}
					return { ...prev, [questionIndex]: [...current, label] };
				}
				// Single-select: replace selection
				return { ...prev, [questionIndex]: [label] };
			});
		},
		[],
	);

	const handleSubmit = useCallback(async () => {
		if (isSubmitting) return;

		// Build answers string
		const answers = questions
			.map((q, idx) => {
				const selected = selections[idx] || [];
				const answerParts = selected.map((label) => {
					if (label === "__other__") {
						return otherText[idx] || "Other";
					}
					return label;
				});
				return `${q.header}: ${answerParts.join(", ") || "No selection"}`;
			})
			.join("\n");

		setIsSubmitting(true);
		try {
			await onSubmit(answers);
		} finally {
			setIsSubmitting(false);
		}
	}, [questions, selections, otherText, isSubmitting, onSubmit]);

	// Check if all questions have at least one selection
	const hasAllSelections = questions.every((_, idx) => {
		const selected = selections[idx] || [];
		return selected.length > 0;
	});

	// If not active (thread resumed), show a compact completed state
	if (!isActive) {
		return (
			<div className="my-3 rounded-lg border border-muted bg-muted/30 p-3">
				<div className="flex items-center gap-2 text-sm text-muted-foreground">
					<HelpCircle className="h-4 w-4" />
					<span>Questions answered ({questions.length})</span>
					<span className="ml-auto text-xs">Completed</span>
				</div>
			</div>
		);
	}

	return (
		<div className="my-3 rounded-xl border-2 border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20 overflow-hidden">
			{/* Header */}
			<div className="px-4 py-3 bg-blue-100/50 dark:bg-blue-900/30 border-b border-blue-200 dark:border-blue-800">
				<div className="flex items-center gap-2">
					<div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-200 dark:bg-blue-800 flex items-center justify-center">
						<HelpCircle className="h-4 w-4 text-blue-700 dark:text-blue-300" />
					</div>
					<div>
						<p className="text-sm font-medium text-blue-900 dark:text-blue-100">
							Please answer{" "}
							{questions.length === 1 ? "this question" : "these questions"}
						</p>
						<p className="text-xs text-blue-700 dark:text-blue-300">
							Select your choices to continue
						</p>
					</div>
				</div>
			</div>

			{/* Questions */}
			<div className="px-4 py-4 space-y-6">
				{questions.map((q, qIdx) => (
					<div key={q.header} className="space-y-3">
						{/* Question header */}
						<div className="flex items-start gap-2">
							<span className="flex-shrink-0 px-2 py-0.5 rounded bg-blue-200 dark:bg-blue-800 text-xs font-medium text-blue-800 dark:text-blue-200">
								{q.header}
							</span>
							{q.multiSelect && (
								<span className="text-xs text-muted-foreground">
									(select all that apply)
								</span>
							)}
						</div>

						{/* Question text */}
						<p className="text-sm font-medium text-foreground/90">
							{q.question}
						</p>

						{/* Options */}
						<div className="grid gap-2">
							{q.options.map((opt) => {
								const isSelected = (selections[qIdx] || []).includes(opt.label);
								return (
									<button
										key={opt.label}
										type="button"
										onClick={() =>
											toggleSelection(qIdx, opt.label, q.multiSelect || false)
										}
										className={cn(
											"flex items-start gap-3 p-3 rounded-lg border-2 text-left transition-all",
											isSelected
												? "border-blue-500 bg-blue-50 dark:bg-blue-950/50"
												: "border-border hover:border-blue-300 hover:bg-blue-50/50 dark:hover:bg-blue-950/30",
										)}
									>
										{q.multiSelect ? (
											<div
												className={cn(
													"flex-shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center mt-0.5",
													isSelected
														? "bg-blue-500 border-blue-500 text-white"
														: "border-muted-foreground/40",
												)}
											>
												{isSelected && <CheckCircle2 className="h-3 w-3" />}
											</div>
										) : (
											<div
												className={cn(
													"flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center mt-0.5",
													isSelected
														? "bg-blue-500 border-blue-500 text-white"
														: "border-muted-foreground/40",
												)}
											>
												{isSelected && (
													<Circle className="h-2 w-2 fill-current" />
												)}
											</div>
										)}
										<div className="flex-1 min-w-0">
											<p className="text-sm font-medium">{opt.label}</p>
											<p className="text-xs text-muted-foreground mt-0.5">
												{opt.description}
											</p>
										</div>
									</button>
								);
							})}

							{/* Other option */}
							<button
								type="button"
								onClick={() =>
									toggleSelection(qIdx, "__other__", q.multiSelect || false)
								}
								className={cn(
									"flex items-start gap-3 p-3 rounded-lg border-2 text-left transition-all",
									(selections[qIdx] || []).includes("__other__")
										? "border-blue-500 bg-blue-50 dark:bg-blue-950/50"
										: "border-border hover:border-blue-300 hover:bg-blue-50/50 dark:hover:bg-blue-950/30",
								)}
							>
								{q.multiSelect ? (
									<div
										className={cn(
											"flex-shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center mt-0.5",
											(selections[qIdx] || []).includes("__other__")
												? "bg-blue-500 border-blue-500 text-white"
												: "border-muted-foreground/40",
										)}
									>
										{(selections[qIdx] || []).includes("__other__") && (
											<CheckCircle2 className="h-3 w-3" />
										)}
									</div>
								) : (
									<div
										className={cn(
											"flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center mt-0.5",
											(selections[qIdx] || []).includes("__other__")
												? "bg-blue-500 border-blue-500 text-white"
												: "border-muted-foreground/40",
										)}
									>
										{(selections[qIdx] || []).includes("__other__") && (
											<Circle className="h-2 w-2 fill-current" />
										)}
									</div>
								)}
								<div className="flex-1 min-w-0">
									<p className="text-sm font-medium">Other</p>
									<p className="text-xs text-muted-foreground mt-0.5">
										Type your own answer
									</p>
								</div>
							</button>

							{/* Other text input */}
							{(selections[qIdx] || []).includes("__other__") && (
								<div className="pl-8">
									<Input
										value={otherText[qIdx] || ""}
										onChange={(e) =>
											setOtherText((prev) => ({
												...prev,
												[qIdx]: e.target.value,
											}))
										}
										placeholder="Type your answer..."
										className="text-sm"
									/>
								</div>
							)}
						</div>
					</div>
				))}

				{/* Submit button */}
				<div className="flex items-center justify-end pt-2 border-t border-blue-200 dark:border-blue-800">
					<Button
						onClick={handleSubmit}
						disabled={!hasAllSelections || isSubmitting}
						size="sm"
						className="bg-blue-600 hover:bg-blue-700 text-white"
					>
						<MessageSquare className="h-3.5 w-3.5 mr-1.5" />
						{isSubmitting ? "Sending..." : "Continue"}
					</Button>
				</div>
			</div>
		</div>
	);
});
