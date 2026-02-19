/**
 * ConversationView - Complete conversation UI with messages and input
 *
 * Receives raw Zero message rows and pre-fetched parts from parent.
 * Parts are passed down to avoid N+1 queries in each MessageBubble.
 */

import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { ApprovalBanner } from "@/components/chat/ApprovalBanner";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useApprovals } from "@/hooks/use-approvals";
import type { MessagePart } from "@/store/zero-schema";
import type { Thread } from "@/types/thread";
import { MessageBubble } from "./MessageBubble";
import { MessageInput } from "./MessageInput";

/**
 * Zero message row type (snake_case from database)
 */
interface ZeroMessage {
	id: string;
	thread_id: string;
	role: string;
	content: string;
	status: string | null;
	error: string | null;
	created_at: number | null;
}

interface ConversationViewProps {
	thread: Thread;
	messages: readonly ZeroMessage[];
	partsByMessageId: Map<string, MessagePart[]>;
	onSendMessage: (content: string) => void;
	isStreaming?: boolean;
	/** Message ID that is ready for SSE streaming (server confirmed it exists) */
	streamReadyMessageId?: string | null;
	/** Custom renderer for specific tool calls (e.g., habit_checkin, AskUserQuestion) */
	toolCallRenderer?: (
		toolName: string,
		args: unknown,
		status: string | null | undefined,
	) => React.ReactNode | null;
	/** Custom renderer for specific tool results */
	toolResultRenderer?: (
		toolName: string,
		result: unknown,
		error: unknown,
	) => React.ReactNode | null;
}

export function ConversationView({
	thread,
	messages,
	partsByMessageId,
	onSendMessage,
	isStreaming = false,
	streamReadyMessageId,
	toolCallRenderer,
	toolResultRenderer,
}: ConversationViewProps) {
	// Check for pending approvals for this thread
	const { pendingApprovals } = useApprovals();
	const hasPendingApprovals = pendingApprovals.some(
		(a) => a.threadId === thread.id,
	);

	return (
		<div className="flex flex-col h-[calc(100svh-3.5rem)] md:h-[calc(100svh-3rem)] bg-background">
			{/* Header */}
			<div className="border-b border-border bg-background/50 backdrop-blur p-2 px-4 flex items-center gap-3 h-12 flex-shrink-0">
				<Link to="/chat" search={{ filter: "all" }}>
					<Button
						variant="ghost"
						size="icon"
						className="h-8 w-8 hover:bg-muted"
					>
						<ArrowLeft className="h-4 w-4 text-muted-foreground" />
					</Button>
				</Link>
				<div className="flex-1 min-w-0 flex items-center gap-2">
					<h1 className="font-medium text-sm truncate">
						{thread.title || "Untitled Conversation"}
					</h1>
					<span className="text-muted-foreground text-xs">-</span>
					<p className="text-xs text-muted-foreground font-mono">
						{thread.messageCount} msgs
					</p>
				</div>
			</div>

			{/* Messages */}
			<ScrollArea className="flex-1 p-0 w-full">
				<div className="max-w-3xl mx-auto p-4 pb-4">
					{/*
            Render messages in natural order (oldest first).
            Parts are passed down from parent to avoid N+1 queries.
          */}
					<div className="flex flex-col gap-4">
						{messages.map((message) => (
							<MessageBubble
								key={message.id}
								message={message}
								parts={partsByMessageId.get(message.id)}
								streamReady={message.id === streamReadyMessageId}
								toolCallRenderer={toolCallRenderer}
								toolResultRenderer={toolResultRenderer}
							/>
						))}

						{/* Approval banner - shown when there are pending approvals for this thread */}
						{hasPendingApprovals && (
							<ApprovalBanner threadId={thread.id} />
						)}
					</div>
				</div>
			</ScrollArea>

			{/* Input */}
			<div className="p-4 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 border-t border-border/40 flex-shrink-0">
				<div className="max-w-3xl mx-auto">
					<MessageInput onSend={onSendMessage} isStreaming={isStreaming} />
				</div>
			</div>
		</div>
	);
}
