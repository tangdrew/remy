/**
 * ThreadPanel - Full conversation view for a selected thread
 * Integrates with existing ConversationView components
 */

import {
	ChevronDown,
	HelpCircle,
	MessageSquare,
	Pause,
	Play,
	Sparkles,
	X,
} from "lucide-react";
import { useCallback, useMemo } from "react";
import { AskUserQuestionCard } from "@/components/chat/AskUserQuestionCard";
import { InputRequestCard } from "@/components/chat/InputRequestCard";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { MessageInput } from "@/components/chat/MessageInput";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { generateId, triggerRun } from "@/lib/hub-client";
import { mutators, queries, useQuery, useZero } from "@/store/zero";
import type { Thread } from "@/types/thread";
import { PlanReviewCard } from "./PlanReviewCard";

interface ThreadPanelProps {
	thread: Thread;
	taskId: string;
	onClose: () => void;
	onResume: (threadId: string) => Promise<void>;
	onApprovePlan?: (threadId: string) => Promise<void>;
	onRejectPlan?: (threadId: string) => Promise<void>;
}

export function ThreadPanel({
	thread,
	taskId: _taskId,
	onClose,
	onResume,
	onApprovePlan,
	onRejectPlan,
}: ThreadPanelProps) {
	const zero = useZero();

	// Fetch messages for this thread
	const [messageRows] = useQuery(
		queries.messages.byThread({ threadId: thread.id }),
	);

	// Fetch message parts (batch query)
	const messageIds = useMemo(() => messageRows.map((m) => m.id), [messageRows]);
	const [allParts] = useQuery(queries.messageParts.byMessages({ messageIds }));

	// Group parts by message ID
	const partsByMessageId = useMemo(() => {
		const map = new Map<string, typeof allParts>();
		for (const part of allParts || []) {
			const existing = map.get(part.message_id) || [];
			existing.push(part);
			map.set(part.message_id, existing);
		}
		return map;
	}, [allParts]);

	// Check if streaming
	const isStreaming = useMemo(() => {
		return messageRows.some(
			(row) => row.role === "assistant" && row.status === "streaming",
		);
	}, [messageRows]);

	const handleSendMessage = useCallback(
		async (content: string) => {
			// If thread was waiting, resume it first
			if (thread.status === "waiting") {
				await onResume(thread.id);
			}

			const userMessageId = generateId("msg");
			const assistantMessageId = generateId("msg");
			const userPartId = generateId("part");
			const timestamp = Date.now();

			await zero.mutate(
				mutators.messages.send({
					threadId: thread.id,
					content,
					userMessageId,
					assistantMessageId,
					userPartId,
					timestamp,
				}),
			);

			try {
				await triggerRun(thread.id, {
					assistantMessageId,
					userMessageId,
					userPartId,
					userContent: content,
					timestamp,
				});
			} catch (error) {
				console.error("Failed to trigger AI run:", error);
			}
		},
		[thread, zero, onResume],
	);

	const handleResumeThread = useCallback(() => {
		onResume(thread.id);
	}, [thread.id, onResume]);

	const handlePauseThread = useCallback(async () => {
		await zero.mutate(
			mutators.threads.pause({
				id: thread.id,
				timestamp: Date.now(),
			}),
		);
	}, [thread.id, zero]);

	const handleCancelThread = useCallback(async () => {
		await zero.mutate(
			mutators.threads.update({
				id: thread.id,
				status: "archived",
				timestamp: Date.now(),
			}),
		);
		onClose();
	}, [thread.id, zero, onClose]);

	// Custom renderer for AskUserQuestion tool calls (from Claude Code SDK)
	// Renders structured multiple-choice questions
	const toolCallRenderer = useCallback(
		(toolName: string, args: unknown, _status: string | null | undefined) => {
			// Only handle AskUserQuestion tool
			if (toolName !== "AskUserQuestion") {
				return null;
			}

			// Type guard for AskUserQuestion arguments
			const argsObj = args as {
				questions?: Array<{
					question: string;
					header: string;
					options: Array<{ label: string; description: string }>;
					multiSelect?: boolean;
				}>;
			} | null;

			if (!argsObj?.questions || argsObj.questions.length === 0) {
				return null;
			}

			// Check if this is the active request (thread is currently waiting)
			const isActive = thread.status === "waiting";

			return (
				<AskUserQuestionCard
					questions={argsObj.questions}
					isActive={isActive}
					onSubmit={handleSendMessage}
				/>
			);
		},
		[thread.status, handleSendMessage],
	);

	// Custom renderer for request_user_input tool results
	// Detects the tool by either:
	// 1. tool_name === "request_user_input"
	// 2. result contains waitingType: "question" (for cases where tool_name is NULL)
	const toolResultRenderer = useCallback(
		(toolName: string, result: unknown, _error: unknown) => {
			// Type guard for the result shape
			const resultObj = result as {
				reason?: string;
				questions?: string[];
				waitingType?: string;
				success?: boolean;
			} | null;

			// Detect request_user_input by tool name OR by result shape
			const isRequestUserInput =
				toolName === "request_user_input" ||
				(resultObj?.waitingType === "question" && resultObj?.success === true);

			if (!isRequestUserInput) {
				return null;
			}

			// Extract reason and questions from the result
			const reason = resultObj?.reason || "Please provide more information";
			const questions = resultObj?.questions;

			// Check if this is the active request (thread is currently waiting)
			const isActive = thread.status === "waiting";

			return (
				<InputRequestCard
					reason={reason}
					questions={questions}
					isActive={isActive}
					onSubmit={handleSendMessage}
				/>
			);
		},
		[thread.status, handleSendMessage],
	);

	return (
		<div className="h-full flex flex-col">
			{/* Panel header */}
			<div className="flex items-center justify-between px-4 py-2 border-b bg-muted/30">
				<div className="flex items-center gap-2">
					<h3 className="font-medium">{thread.title}</h3>
					{thread.status === "waiting" && (
						<Badge
							variant="outline"
							className="text-orange-600 border-orange-300"
						>
							Waiting
						</Badge>
					)}
				</div>
				<div className="flex items-center gap-2">
					{thread.status === "active" && (
						<Button variant="outline" size="sm" onClick={handlePauseThread}>
							<Pause className="h-3 w-3 mr-1" />
							Pause
						</Button>
					)}
					{thread.status === "waiting" && thread.waitingType === "manual" && (
						<Button variant="outline" size="sm" onClick={handleResumeThread}>
							<Play className="h-3 w-3 mr-1" />
							Resume
						</Button>
					)}
					{thread.status !== "resolved" &&
						thread.status !== "archived" &&
						thread.status !== "failed" && (
							<Button
								variant="outline"
								size="sm"
								onClick={handleCancelThread}
								className="text-destructive hover:text-destructive"
							>
								<X className="h-3 w-3 mr-1" />
								Cancel
							</Button>
						)}
					<Button variant="ghost" size="icon" onClick={onClose}>
						<X className="h-4 w-4" />
					</Button>
				</div>
			</div>

			{/* Waiting reason banner - only for non-question types (questions are shown inline via InputRequestCard) */}
			{thread.status === "waiting" &&
				thread.waitingReason &&
				thread.waitingType !== "question" && (
					<WaitingBanner
						reason={thread.waitingReason}
						waitingType={thread.waitingType}
					/>
				)}

			{/* Scrollable Content Area: Messages + Plan */}
			<ScrollArea className="flex-1 p-0 w-full">
				<div className="flex flex-col min-h-full">
					{/* Plan Section - Interactive if waiting for review, read-only if active/resolved */}
					{thread.plan && (
						<div className="border-b bg-muted/10">
							{thread.status === "planning" && onApprovePlan && onRejectPlan ? (
								<div className="p-4">
									<PlanReviewCard
										thread={thread}
										onApprove={() => onApprovePlan(thread.id)}
										onReject={() => onRejectPlan(thread.id)}
										className="border-none shadow-none bg-transparent"
									/>
								</div>
							) : thread.status !== "planning" ? (
								<Collapsible>
									<CollapsibleTrigger className="flex w-full items-center justify-between px-4 py-2 text-sm font-medium hover:bg-muted/20 transition-colors [&[data-state=open]>svg]:rotate-180">
										<div className="flex items-center gap-2">
											<Sparkles className="h-4 w-4 text-primary" />
											<span>Execution Plan</span>
											<Badge variant="outline" className="text-[10px] h-5">
												{thread.plan.steps.length} steps
											</Badge>
										</div>
										<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200" />
									</CollapsibleTrigger>
									<CollapsibleContent>
										<div className="px-4 pb-4 pt-2 space-y-3 max-h-[300px] overflow-y-auto">
											{thread.plan.steps.map((step, index) => (
												<div key={step.id} className="flex items-start gap-3">
													<span className="flex-shrink-0 w-5 h-5 rounded-full bg-muted border flex items-center justify-center text-[10px] font-medium text-muted-foreground">
														{index + 1}
													</span>
													<div className="flex-1 min-w-0">
														<p className="text-sm font-medium leading-none mb-1">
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
									</CollapsibleContent>
								</Collapsible>
							) : null}
						</div>
					)}

					{/* Messages */}
					<div className="max-w-3xl mx-auto p-4 pb-4 w-full">
						<div className="flex flex-col gap-4">
							{messageRows.map((message) => (
								<MessageBubble
									key={message.id}
									message={message}
									parts={partsByMessageId.get(message.id)}
									toolCallRenderer={toolCallRenderer}
									toolResultRenderer={toolResultRenderer}
								/>
							))}
						</div>
					</div>
				</div>
			</ScrollArea>

			{/* Input */}
			<div className="p-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-t border-border/40 flex-shrink-0">
				<div className="max-w-3xl mx-auto">
					{/* Contextual hint when waiting for user input */}
					{thread.status === "waiting" && thread.waitingType === "question" && (
						<div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground">
							<MessageSquare className="h-4 w-4" />
							<span>Reply to continue the conversation</span>
						</div>
					)}
					<MessageInput
						onSend={handleSendMessage}
						disabled={isStreaming}
						placeholder={
							thread.status === "waiting" && thread.waitingType === "question"
								? "Type your response..."
								: "Message Remy..."
						}
					/>
				</div>
			</div>
		</div>
	);
}

/**
 * Enhanced waiting banner that parses and displays questions nicely
 */
function WaitingBanner({
	reason,
	waitingType,
}: {
	reason: string;
	waitingType?: string;
}) {
	// Parse the reason to extract questions if present
	// Format: "Main reason\n\nQuestions:\n1. Question one\n2. Question two"
	const { mainReason, questions } = parseWaitingReason(reason);

	const isQuestionType = waitingType === "question";

	return (
		<div className="px-4 py-3 bg-orange-50 dark:bg-orange-950/30 border-b border-orange-200 dark:border-orange-900">
			<div className="flex items-start gap-3">
				<div className="flex-shrink-0 mt-0.5">
					<HelpCircle className="h-5 w-5 text-orange-600 dark:text-orange-400" />
				</div>
				<div className="flex-1 min-w-0">
					<p className="text-sm font-medium text-orange-800 dark:text-orange-200 mb-1">
						{isQuestionType ? "Remy needs your input" : "Waiting"}
					</p>
					<p className="text-sm text-orange-700 dark:text-orange-300">
						{mainReason}
					</p>

					{questions.length > 0 && (
						<ol className="mt-3 space-y-2 list-none">
							{questions.map((question, idx) => (
								<li
									key={question.slice(0, 50)}
									className="flex items-start gap-2 text-sm text-orange-700 dark:text-orange-300"
								>
									<span className="flex-shrink-0 w-5 h-5 rounded-full bg-orange-200 dark:bg-orange-800 flex items-center justify-center text-xs font-medium text-orange-800 dark:text-orange-200">
										{idx + 1}
									</span>
									<span>{question}</span>
								</li>
							))}
						</ol>
					)}
				</div>
			</div>
		</div>
	);
}

/**
 * Parse waiting reason to extract main reason and questions
 */
function parseWaitingReason(reason: string): {
	mainReason: string;
	questions: string[];
} {
	// Check if reason contains "Questions:" section
	const questionsMarker = "\n\nQuestions:\n";
	const markerIndex = reason.indexOf(questionsMarker);

	if (markerIndex === -1) {
		// No questions section, check for numbered list pattern directly
		const lines = reason.split("\n").filter((l) => l.trim());
		const numberedPattern = /^\d+\.\s+/;

		// If all lines (or most) are numbered, treat as questions
		const numberedLines = lines.filter((l) => numberedPattern.test(l.trim()));
		if (numberedLines.length >= 2 && numberedLines.length === lines.length) {
			return {
				mainReason: "Please answer the following questions:",
				questions: numberedLines.map((l) =>
					l.replace(numberedPattern, "").trim(),
				),
			};
		}

		return { mainReason: reason, questions: [] };
	}

	// Split into main reason and questions
	const mainReason = reason.substring(0, markerIndex).trim();
	const questionsSection = reason.substring(
		markerIndex + questionsMarker.length,
	);

	// Parse numbered questions (e.g., "1. Question one")
	const questions = questionsSection
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => /^\d+\.\s+/.test(line))
		.map((line) => line.replace(/^\d+\.\s+/, "").trim());

	return { mainReason, questions };
}
