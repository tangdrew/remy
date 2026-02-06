/**
 * ThreadPanel - Full conversation view for a selected thread
 * Integrates with existing ConversationView components
 */

import {
	Check,
	ChevronDown,
	Circle,
	HelpCircle,
	Loader2,
	MessageSquare,
	Pause,
	Play,
	Sparkles,
	X,
	XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApprovalBanner } from "@/components/chat/ApprovalBanner";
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
import { cn } from "@/lib/utils";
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

	// Track which message ID is ready for SSE streaming
	// Set after triggerRun completes, confirming the message exists in the database
	const [streamReadyMessageId, setStreamReadyMessageId] = useState<
		string | null
	>(null);

	// Fetch messages for this thread
	const [messageRows] = useQuery(
		queries.messages.byThread({ threadId: thread.id }),
	);

	// Fetch message parts (batch query)
	const messageIds = useMemo(() => messageRows.map((m) => m.id), [messageRows]);
	const [allParts] = useQuery(queries.messageParts.byMessages({ messageIds }));

	// Group parts by message ID and sort by part_index for chronological ordering
	const partsByMessageId = useMemo(() => {
		const map = new Map<string, typeof allParts>();
		for (const part of allParts || []) {
			const existing = map.get(part.message_id) || [];
			existing.push(part);
			map.set(part.message_id, existing);
		}
		// Sort each message's parts by part_index to ensure chronological order
		for (const [, parts] of map) {
			parts.sort((a, b) => a.part_index - b.part_index);
		}
		return map;
	}, [allParts]);

	// Check if streaming
	const isStreaming = useMemo(() => {
		return messageRows.some(
			(row) => row.role === "assistant" && row.status === "streaming",
		);
	}, [messageRows]);

	// Clear streamReadyMessageId when the message is no longer streaming
	useEffect(() => {
		if (streamReadyMessageId) {
			const message = messageRows.find((m) => m.id === streamReadyMessageId);
			if (message && message.status !== "streaming") {
				setStreamReadyMessageId(null);
			}
		}
	}, [streamReadyMessageId, messageRows]);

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

				// Now that triggerRun has confirmed the message exists in the database,
				// mark it as ready for SSE streaming
				setStreamReadyMessageId(assistantMessageId);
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

	// Custom renderer for tool calls that need special UI:
	// - AskUserQuestion (Claude Code SDK's built-in tool)
	// - request_user_input (our custom tool)
	const toolCallRenderer = useCallback(
		(toolName: string, args: unknown, _status: string | null | undefined) => {
			// Check if this is the active request (thread is currently waiting)
			const isActive = thread.status === "waiting";

			// Handle AskUserQuestion tool (Claude Code SDK built-in)
			if (toolName === "AskUserQuestion") {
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

				return (
					<AskUserQuestionCard
						questions={argsObj.questions}
						isActive={isActive}
						onSubmit={handleSendMessage}
					/>
				);
			}

			// Handle request_user_input tool (our custom tool)
			if (toolName === "request_user_input") {
				// Type guard for request_user_input arguments
				const argsObj = args as {
					reason?: string;
					questions?: string[];
				} | null;

				if (!argsObj?.reason) {
					return null;
				}

				return (
					<InputRequestCard
						reason={argsObj.reason}
						questions={argsObj.questions}
						isActive={isActive}
						onSubmit={handleSendMessage}
					/>
				);
			}

			return null;
		},
		[thread.status, handleSendMessage],
	);

	// Custom renderer for request_user_input tool results
	// Since we render the InputRequestCard on the tool_call, we hide the tool_result
	// to avoid showing duplicate/redundant information
	const toolResultRenderer = useCallback(
		(toolName: string, _result: unknown, _error: unknown) => {
			// Hide the tool result for request_user_input since the tool_call already shows InputRequestCard
			if (toolName === "request_user_input") {
				// Return empty fragment to hide the default tool result renderer
				return <></>;
			}

			return null;
		},
		[],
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

			{/* Waiting reason banner - only for manual/other types (questions shown inline, approvals shown via ApprovalBanner) */}
			{thread.status === "waiting" &&
				thread.waitingReason &&
				thread.waitingType !== "question" &&
				thread.waitingType !== "approval" && (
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
											<Badge
												variant="outline"
												className={cn(
													"text-[10px] h-5",
													thread.plan.steps.some((s) => s.status === "running") &&
														"border-blue-500/50 text-blue-600 dark:text-blue-400",
													thread.plan.steps.some((s) => s.status === "failed") &&
														"border-red-500/50 text-red-600 dark:text-red-400",
													thread.plan.steps.every((s) => s.status === "completed") &&
														"border-green-500/50 text-green-600 dark:text-green-400",
												)}
											>
												{thread.plan.steps.filter((s) => s.status === "completed").length}/
												{thread.plan.steps.length} completed
											</Badge>
										</div>
										<ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200" />
									</CollapsibleTrigger>
									<CollapsibleContent>
										<div className="px-4 pb-4 pt-2 space-y-3 max-h-[300px] overflow-y-auto">
											{thread.plan.steps.map((step) => (
												<div
													key={step.id}
													className={cn(
														"flex items-start gap-3 p-2 rounded-lg transition-colors",
														step.status === "running" && "bg-blue-50 dark:bg-blue-950/30",
														step.status === "failed" && "bg-red-50 dark:bg-red-950/30",
													)}
												>
													<div className="flex-shrink-0 mt-0.5">
														{step.status === "completed" && (
															<Check className="h-4 w-4 text-green-600 dark:text-green-400" />
														)}
														{step.status === "running" && (
															<Loader2 className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
														)}
														{step.status === "failed" && (
															<XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />
														)}
														{step.status === "pending" && (
															<Circle className="h-4 w-4 text-muted-foreground" />
														)}
													</div>
													<div className="flex-1 min-w-0">
														<p
															className={cn(
																"text-sm font-medium leading-none mb-1",
																step.status === "completed" &&
																	"text-muted-foreground line-through",
																step.status === "failed" && "text-red-700 dark:text-red-400",
															)}
														>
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
									streamReady={message.id === streamReadyMessageId}
									toolCallRenderer={toolCallRenderer}
									toolResultRenderer={toolResultRenderer}
								/>
							))}

							{/* Approval banner - shown inline at bottom of messages when waiting for approval */}
							{thread.status === "waiting" &&
								thread.waitingType === "approval" && (
									<ApprovalBanner threadId={thread.id} />
								)}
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
