/**
 * MessageList - Display messages for a selected thread
 */

import { useEffect, useRef } from "react";
import { useThreadMessages } from "../store";
import { MessageBubble } from "./MessageBubble";

interface MessageListProps {
	threadId: string;
}

export function MessageList({ threadId }: MessageListProps) {
	const { messages, isLoading } = useThreadMessages(threadId);
	const messagesEndRef = useRef<HTMLDivElement>(null);

	// Auto-scroll to bottom when new messages arrive
	useEffect(() => {
		messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
	});

	if (!threadId) {
		return (
			<div className="flex items-center justify-center h-full text-muted-foreground">
				Select a thread to view messages
			</div>
		);
	}

	if (isLoading && messages.length === 0) {
		return (
			<div className="flex items-center justify-center h-full text-muted-foreground">
				Loading messages...
			</div>
		);
	}

	if (messages.length === 0) {
		return (
			<div className="flex items-center justify-center h-full text-muted-foreground">
				No messages yet. Start a conversation!
			</div>
		);
	}

	return (
		<div className="flex flex-col h-full overflow-y-auto p-4">
			{messages.map((message) => (
				<MessageBubble key={message.id} message={message} />
			))}
			<div ref={messagesEndRef} />
		</div>
	);
}
