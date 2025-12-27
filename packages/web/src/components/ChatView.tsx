/**
 * ChatView - Combined message list and input for a thread
 * Handles message loading and real-time updates with smart auto-scroll
 */

import type { Message } from "@remy/core";
import { MessageCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMessages } from "../lib/hub-client";
import { MessageBubble } from "./MessageBubble";
import { MessageInput } from "./MessageInput";

interface ChatViewProps {
	threadId: string;
}

/**
 * Loading skeleton for messages
 */
function MessageSkeleton() {
	return (
		<div className="flex gap-3 px-4 py-3">
			<Skeleton className="size-8 shrink-0 rounded-full" />
			<div className="flex-1 space-y-2">
				<Skeleton className="h-3 w-16" />
				<Skeleton className="h-4 w-full" />
				<Skeleton className="h-4 w-3/4" />
			</div>
		</div>
	);
}

/**
 * Empty state for new threads
 */
function EmptyState() {
	return (
		<div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
			<div className="flex size-12 items-center justify-center rounded-full bg-muted">
				<MessageCircle className="size-6 text-muted-foreground" />
			</div>
			<div className="space-y-1">
				<h3 className="text-sm font-medium">No messages yet</h3>
				<p className="text-xs text-muted-foreground">
					Start a conversation by sending a message below
				</p>
			</div>
		</div>
	);
}

export function ChatView({ threadId }: ChatViewProps) {
	const [messages, setMessages] = useState<Message[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const messagesEndRef = useRef<HTMLDivElement>(null);
	const scrollViewportRef = useRef<HTMLDivElement>(null);
	const [userHasScrolledUp, setUserHasScrolledUp] = useState(false);
	const previousMessageCount = useRef(0);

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
		setUserHasScrolledUp(false); // Reset scroll state on thread change
		previousMessageCount.current = 0;
	}, [loadMessages]);

	// Track if user has scrolled up
	useEffect(() => {
		const viewport = scrollViewportRef.current;
		if (!viewport) return;

		const handleScroll = () => {
			const { scrollTop, scrollHeight, clientHeight } = viewport;
			const isAtBottom = scrollHeight - scrollTop - clientHeight < 10;
			setUserHasScrolledUp(!isAtBottom);
		};

		viewport.addEventListener("scroll", handleScroll);
		return () => viewport.removeEventListener("scroll", handleScroll);
	}, []);

	// Smart auto-scroll: scroll to bottom on new messages, but not if user scrolled up
	useEffect(() => {
		if (messages.length === 0) return;

		// Scroll to bottom if:
		// 1. New messages arrived (count increased)
		// 2. User hasn't scrolled up to read history
		const hasNewMessages = messages.length > previousMessageCount.current;
		previousMessageCount.current = messages.length;

		if (hasNewMessages && !userHasScrolledUp) {
			messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
		}
	}, [messages, userHasScrolledUp]);

	// Handle message sent - refetch after a short delay to get the response
	const handleMessageSent = useCallback(() => {
		// User just sent a message, so scroll to bottom
		setUserHasScrolledUp(false);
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
					<div className="flex h-full flex-col py-2">
						<MessageSkeleton />
						<MessageSkeleton />
						<MessageSkeleton />
					</div>
				) : messages.length === 0 ? (
					<EmptyState />
				) : (
					<ScrollArea className="h-full">
						<div
							ref={scrollViewportRef}
							className="flex flex-col"
							style={{ minHeight: "100%" }}
						>
							{messages.map((message) => (
								<MessageBubble key={message.id} message={message} />
							))}
							<div ref={messagesEndRef} className="h-px" />
						</div>
					</ScrollArea>
				)}
			</div>
			<MessageInput threadId={threadId} onMessageSent={handleMessageSent} />
		</>
	);
}
