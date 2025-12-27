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
		<div className="flex gap-4 px-6 py-6">
			<Skeleton className="size-7 shrink-0 rounded-full" />
			<div className="flex-1 space-y-2">
				<Skeleton className="h-4 w-24" />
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
		<div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center animate-in fade-in duration-500">
			<div className="flex size-12 items-center justify-center rounded-full bg-accent/20">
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
	const scrollAreaRef = useRef<HTMLDivElement>(null);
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

	// Track if user has scrolled up by attaching listener to the actual viewport
	useEffect(() => {
		const scrollAreaRoot = scrollAreaRef.current;
		// Radix UI ScrollArea viewport selector
		const viewport = scrollAreaRoot?.querySelector('[data-radix-scroll-area-viewport]') as HTMLElement;
		
		if (!viewport) return;

		const handleScroll = () => {
			const { scrollTop, scrollHeight, clientHeight } = viewport;
			// Consider "at bottom" if within 20px of the bottom
			const isAtBottom = scrollHeight - scrollTop - clientHeight < 20;
			setUserHasScrolledUp(!isAtBottom);
		};

		viewport.addEventListener("scroll", handleScroll);
		return () => viewport.removeEventListener("scroll", handleScroll);
	}, [isLoading, messages.length]); // Re-attach if DOM changes (though viewport shouldn't change often)

	// Smart auto-scroll: scroll to bottom on new messages, but not if user scrolled up
	useEffect(() => {
		if (messages.length === 0) return;

		// Scroll to bottom if:
		// 1. New messages arrived (count increased)
		// 2. OR User hasn't scrolled up (initial load or staying at bottom)
		const hasNewMessages = messages.length > previousMessageCount.current;
		previousMessageCount.current = messages.length;

		if ((hasNewMessages && !userHasScrolledUp) || (!userHasScrolledUp && messages.length > 0)) {
			// Small timeout to ensure DOM is updated
			setTimeout(() => {
				messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
			}, 100);
		}
	}, [messages, userHasScrolledUp]);

	// Handle message sent - refetch after a short delay to get the response
	const handleMessageSent = useCallback(() => {
		// User just sent a message, so force scroll to bottom
		setUserHasScrolledUp(false);
		// Refetch immediately for the user's message
		loadMessages();
		// Refetch again after a delay for the assistant's response
		setTimeout(loadMessages, 2000);
		setTimeout(loadMessages, 5000);
	}, [loadMessages]);

	return (
		<>
			<div className="flex-1 overflow-hidden relative">
				{isLoading && messages.length === 0 ? (
					<div className="flex h-full flex-col py-2">
						<MessageSkeleton />
						<MessageSkeleton />
						<MessageSkeleton />
					</div>
				) : messages.length === 0 ? (
					<EmptyState />
				) : (
					<ScrollArea ref={scrollAreaRef} className="h-full w-full">
						<div
							className="flex flex-col max-w-3xl mx-auto pb-4"
							style={{ minHeight: "100%" }}
						>
							{messages.map((message) => (
								<MessageBubble key={message.id} message={message} />
							))}
							<div ref={messagesEndRef} className="h-4" />
						</div>
					</ScrollArea>
				)}
			</div>
			<div className="flex-none bg-background/80 backdrop-blur z-10">
				<MessageInput threadId={threadId} onMessageSent={handleMessageSent} />
			</div>
		</>
	);
}
