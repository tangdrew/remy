/**
 * ChatView - Combined message list and input for a thread
 * Handles message loading and real-time updates
 */

import type { Message } from "@remy/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMessages } from "../lib/hub-client";
import { MessageBubble } from "./MessageBubble";
import { MessageInput } from "./MessageInput";

interface ChatViewProps {
	threadId: string;
}

export function ChatView({ threadId }: ChatViewProps) {
	const [messages, setMessages] = useState<Message[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const messagesEndRef = useRef<HTMLDivElement>(null);

	const loadMessages = useCallback(async () => {
		if (!threadId) return;

		setIsLoading(true);
		try {
			const fetchedMessages = await fetchMessages(threadId);
			setMessages(fetchedMessages);
		} catch (error) {
			console.error("[ChatView] Error loading messages:", error);
		} finally {
			setIsLoading(false);
		}
	}, [threadId]);

	// Load messages when thread changes
	useEffect(() => {
		loadMessages();
	}, [loadMessages]);

	// Auto-scroll to bottom when new messages arrive
	useEffect(() => {
		messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
	});

	// Handle message sent - refetch after a short delay to get the response
	const handleMessageSent = useCallback(() => {
		// Refetch immediately for the user's message
		loadMessages();
		// Refetch again after a delay for the assistant's response
		setTimeout(loadMessages, 2000);
		setTimeout(loadMessages, 5000);
	}, [loadMessages]);

	return (
		<>
			<div className="flex-1 overflow-hidden">
				{isLoading && messages.length === 0 ? (
					<div className="flex items-center justify-center h-full text-muted-foreground">
						Loading messages...
					</div>
				) : messages.length === 0 ? (
					<div className="flex items-center justify-center h-full text-muted-foreground">
						No messages yet. Start a conversation!
					</div>
				) : (
					<div className="flex flex-col h-full overflow-y-auto p-4">
						{messages.map((message) => (
							<MessageBubble key={message.id} message={message} />
						))}
						<div ref={messagesEndRef} />
					</div>
				)}
			</div>
			<MessageInput threadId={threadId} onMessageSent={handleMessageSent} />
		</>
	);
}
