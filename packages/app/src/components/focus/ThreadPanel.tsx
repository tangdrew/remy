/**
 * ThreadPanel - Full conversation view for a selected thread
 * Integrates with existing ConversationView components
 */

import { useMemo, useCallback } from "react";
import { X, Play, Pause } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MessageBubble } from "@/components/chat/MessageBubble";
import { MessageInput } from "@/components/chat/MessageInput";
import { queries, useQuery, useZero, mutators } from "@/store/zero";
import { generateId, triggerRun } from "@/lib/hub-client";
import type { Thread } from "@/types/thread";

interface ThreadPanelProps {
	thread: Thread;
	taskId: string;
	onClose: () => void;
	onResume: (threadId: string) => Promise<void>;
}

export function ThreadPanel({
	thread,
	taskId: _taskId,
	onClose,
	onResume,
}: ThreadPanelProps) {
	const zero = useZero();

	// Fetch messages for this thread
	const [messageRows] = useQuery(
		queries.messages.byThread({ threadId: thread.id }),
	);

	// Fetch message parts (batch query)
	const messageIds = useMemo(
		() => messageRows.map((m) => m.id),
		[messageRows],
	);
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

			{/* Waiting reason banner */}
			{thread.status === "waiting" && thread.waitingReason && (
				<div className="px-4 py-2 bg-orange-50 dark:bg-orange-950/30 border-b border-orange-200 dark:border-orange-900">
					<p className="text-sm text-orange-700 dark:text-orange-300">
						<strong>Waiting for:</strong> {thread.waitingReason}
					</p>
				</div>
			)}

			{/* Messages */}
			<ScrollArea className="flex-1 p-0 w-full">
				<div className="max-w-3xl mx-auto p-4 pb-4">
					<div className="flex flex-col gap-4">
						{messageRows.map((message) => (
							<MessageBubble
								key={message.id}
								message={message}
								parts={partsByMessageId.get(message.id)}
							/>
						))}
					</div>
				</div>
			</ScrollArea>

			{/* Input */}
			<div className="p-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-t border-border/40 flex-shrink-0">
				<div className="max-w-3xl mx-auto">
					<MessageInput onSend={handleSendMessage} disabled={isStreaming} />
				</div>
			</div>
		</div>
	);
}
