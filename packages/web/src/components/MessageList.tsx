/**
 * MessageList - Display messages for a selected thread
 * Features smart auto-scroll and loading states
 */

import { MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { useThreadMessages } from "../store";
import { MessageBubble } from "./MessageBubble";

interface MessageListProps {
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
 * Empty state for threads with no messages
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
					Start a conversation by sending a message
				</p>
			</div>
		</div>
	);
}

/**
 * Placeholder state when no thread is selected
 */
function NoThreadSelected() {
	return (
		<div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
			<div className="flex size-12 items-center justify-center rounded-full bg-muted">
				<MessageCircle className="size-6 text-muted-foreground" />
			</div>
			<div className="space-y-1">
				<h3 className="text-sm font-medium">No thread selected</h3>
				<p className="text-xs text-muted-foreground">
					Select a thread from the sidebar to view messages
				</p>
			</div>
		</div>
	);
}

export function MessageList({ threadId }: MessageListProps) {
	const { messages, isLoading } = useThreadMessages(threadId);
	const messagesEndRef = useRef<HTMLDivElement>(null);
	const scrollViewportRef = useRef<HTMLDivElement>(null);
	const [userHasScrolledUp, setUserHasScrolledUp] = useState(false);
	const previousMessageCount = useRef(0);

	// Reset scroll state when thread changes
	useEffect(() => {
		setUserHasScrolledUp(false);
		previousMessageCount.current = 0;
	}, [threadId]);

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

	if (!threadId) {
		return <NoThreadSelected />;
	}

	if (isLoading && messages.length === 0) {
		return (
			<div className="flex h-full flex-col py-2">
				<MessageSkeleton />
				<MessageSkeleton />
				<MessageSkeleton />
			</div>
		);
	}

	if (messages.length === 0) {
		return <EmptyState />;
	}

	return (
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
	);
}
