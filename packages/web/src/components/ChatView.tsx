/**
 * ChatView - Combined message list and input for a thread
 * Handles message loading and real-time updates with smart auto-scroll
 */

import type { Message } from "@remy/core";
import { MessageCircle, Sparkles, ChevronLeft, Settings } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
	fetchMessages,
	fetchToolCalls,
	type PersistedToolCall,
} from "../lib/hub-client";
import { Markdown } from "./Markdown";
import { MessageBubble } from "./MessageBubble";
import { MessageInput } from "./MessageInput";
import { type ToolCall, ToolCallList } from "./ToolCallBlock";
import { ThreadSettingsModal } from "./ThreadSettingsModal";

interface ChatViewProps {
	threadId: string;
	/** Content being streamed from the assistant */
	streamingContent?: string;
	/** Whether the assistant is currently streaming a response */
	isStreaming?: boolean;
	/** Active tool calls during streaming */
	activeToolCalls?: ToolCall[];
	/** Called when streaming ends - triggers message refetch */
	onStreamingEnd?: () => void;
	/** Called when user sends a message - clears tool calls */
	onMessageSent?: () => void;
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

/**
 * Streaming message component - shows the assistant's response as it streams
 */
function StreamingMessage({
	content,
	toolCalls = [],
}: {
	content: string;
	toolCalls?: ToolCall[];
}) {
	return (
		<div className="group flex w-full gap-4 px-6 py-6 transition-colors">
			{/* Avatar column */}
			<div className="shrink-0 pt-1">
				<Avatar className="size-7 border border-border/50 shadow-sm bg-primary/10">
					<AvatarFallback className="text-[10px] font-medium text-primary">
						<Sparkles className="size-4 animate-pulse" />
					</AvatarFallback>
				</Avatar>
			</div>

			{/* Content column */}
			<div className="flex-1 min-w-0 space-y-1">
				<div className="flex items-center gap-2">
					<span className="text-xs font-semibold text-foreground/80">Remy</span>
					<span className="text-[10px] text-muted-foreground flex items-center gap-1">
						<span className="inline-block w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
						typing...
					</span>
				</div>

				{/* Tool calls section - Below content now */}
				<div className="text-sm leading-relaxed text-foreground/90 markdown-content">
					{content ? (
						<>
							<Markdown>{content}</Markdown>
							<span className="inline-block w-2 h-4 ml-0.5 bg-primary/60 animate-pulse" />
						</>
					) : toolCalls.length === 0 ? (
						<span className="inline-flex items-center gap-1 text-muted-foreground">
							<span
								className="inline-block w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce"
								style={{ animationDelay: "0ms" }}
							/>
							<span
								className="inline-block w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce"
								style={{ animationDelay: "150ms" }}
							/>
							<span
								className="inline-block w-1.5 h-1.5 rounded-full bg-muted-foreground/50 animate-bounce"
								style={{ animationDelay: "300ms" }}
							/>
						</span>
					) : null}
				</div>

				{toolCalls.length > 0 && (
					<ToolCallList toolCalls={toolCalls} className="mt-3" />
				)}
			</div>
		</div>
	);
}

/**
 * Convert persisted tool call to UI tool call format
 */
function persistedToToolCall(tc: PersistedToolCall): ToolCall {
	return {
		callId: tc.id,
		tool: tc.tool,
		status:
			tc.status === "completed"
				? "success"
				: tc.status === "failed"
					? "error"
					: "calling",
		arguments: tc.arguments,
		result: tc.result,
		error:
			tc.error && typeof tc.error === "object" && "message" in tc.error
				? (tc.error as { message: string }).message
				: tc.error
					? String(tc.error)
					: undefined,
	};
}

export function ChatView({
	threadId,
	streamingContent,
	isStreaming,
	activeToolCalls = [],
	onStreamingEnd,
	onMessageSent,
}: ChatViewProps) {
	const [messages, setMessages] = useState<Message[]>([]);
	const [persistedToolCalls, setPersistedToolCalls] = useState<ToolCall[]>([]);
	const [isLoading, setIsLoading] = useState(false);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const messagesEndRef = useRef<HTMLDivElement>(null);
	const scrollAreaRef = useRef<HTMLDivElement>(null);
	const [userHasScrolledUp, setUserHasScrolledUp] = useState(false);
	const previousMessageCount = useRef(0);
	const isMobile = !useMediaQuery("(min-width: 768px)");

	const loadMessages = useCallback(async () => {
		console.log("[ChatView] loadMessages called, threadId:", threadId);
		if (!threadId) {
			console.log("[ChatView] No threadId, returning early");
			return;
		}

		setIsLoading(true);
		try {
			console.log("[ChatView] Fetching messages and tool calls...");
			const [fetchedMessages, fetchedToolCalls] = await Promise.all([
				fetchMessages(threadId),
				fetchToolCalls(threadId),
			]);
			console.log("[ChatView] Fetched", fetchedMessages.length, "messages,", fetchedToolCalls.length, "tool calls");
			setMessages(fetchedMessages);
			setPersistedToolCalls(fetchedToolCalls.map(persistedToToolCall));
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

	// Refetch messages when streaming ends to get the final message
	const wasStreamingRef = useRef(false);
	useEffect(() => {
		if (wasStreamingRef.current && !isStreaming) {
			// Streaming just ended, refetch to get the final saved message
			loadMessages();
			onStreamingEnd?.();
		}
		wasStreamingRef.current = isStreaming ?? false;
	}, [isStreaming, loadMessages, onStreamingEnd]);

	// Track if user has scrolled up by attaching listener to the actual viewport
	useEffect(() => {
		const scrollAreaRoot = scrollAreaRef.current;
		// Radix UI ScrollArea viewport selector
		const viewport = scrollAreaRoot?.querySelector(
			"[data-radix-scroll-area-viewport]",
		) as HTMLElement;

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

	// Smart auto-scroll: scroll to bottom on new messages or streaming updates
	useEffect(() => {
		if (messages.length === 0 && !isStreaming) return;

		// Scroll to bottom if:
		// 1. New messages arrived (count increased)
		// 2. OR User hasn't scrolled up (initial load or staying at bottom)
		// 3. OR Streaming content is being received
		const hasNewMessages = messages.length > previousMessageCount.current;
		previousMessageCount.current = messages.length;

		if (
			(hasNewMessages && !userHasScrolledUp) ||
			(!userHasScrolledUp && (messages.length > 0 || isStreaming))
		) {
			// Small timeout to ensure DOM is updated
			setTimeout(() => {
				messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
			}, 100);
		}
	}, [messages, userHasScrolledUp, isStreaming, streamingContent]);

	// Handle message sent - refetch for user's message, streaming handles assistant response
	const handleMessageSent = useCallback(() => {
		// User just sent a message, so force scroll to bottom
		setUserHasScrolledUp(false);
		// Refetch immediately for the user's message
		loadMessages();
		// Clear tool calls from previous turn
		onMessageSent?.();
		// Note: Assistant's response will appear via streaming, then final message via sync
	}, [loadMessages, onMessageSent]);

	// Determine if we should show the streaming message
	// Hide it if the final assistant message has already arrived to prevent duplicate display
	const shouldShowStreaming = (() => {
		if (!isStreaming) return false;

		const lastMessage = messages[messages.length - 1];
		if (!lastMessage || lastMessage.role !== "assistant") return true;

		// If the last message is from the assistant and its content matches
		// the beginning of what we're streaming, the final message has arrived
		if (streamingContent && streamingContent.length > 20) {
			const streamStart = streamingContent.slice(0, 50).trim();
			const messageStart = lastMessage.content.slice(0, 50).trim();
			if (
				messageStart === streamStart ||
				lastMessage.content.includes(streamStart)
			) {
				return false; // Final message already arrived
			}
		}

		return true;
	})();

	return (
		<div className="flex flex-col h-full overflow-hidden">
			{isMobile && (
				<div className="flex items-center justify-between px-2 h-14 border-b border-border/40 shrink-0 bg-background/95 backdrop-blur z-20">
					<div className="flex items-center">
						<Button
							variant="ghost"
							size="icon"
							className="-ml-1 mr-1 text-muted-foreground"
							asChild
						>
							<Link to="/threads">
								<ChevronLeft className="w-6 h-6" />
							</Link>
						</Button>
						<span className="font-semibold text-sm">Thread</span>
					</div>
					<Button
						variant="ghost"
						size="icon"
						className="text-muted-foreground"
						onClick={() => setSettingsOpen(true)}
					>
						<Settings className="w-5 h-5" />
					</Button>
				</div>
			)}
			{!isMobile && (
				<div className="flex items-center justify-end px-4 h-12 border-b border-border/40 shrink-0 bg-background/95 backdrop-blur z-20">
					<Button
						variant="ghost"
						size="icon"
						className="text-muted-foreground"
						onClick={() => setSettingsOpen(true)}
					>
						<Settings className="w-5 h-5" />
					</Button>
				</div>
			)}
			<div className="flex-1 min-h-0 overflow-hidden relative">
				{isLoading && messages.length === 0 ? (
					<div className="flex h-full flex-col py-2 overflow-y-auto">
						<MessageSkeleton />
						<MessageSkeleton />
						<MessageSkeleton />
					</div>
				) : messages.length === 0 && !isStreaming ? (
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
							{/* Show streaming message when assistant is responding, but hide if final message already arrived */}
							{shouldShowStreaming && (
								<StreamingMessage
									content={streamingContent || ""}
									toolCalls={activeToolCalls}
								/>
							)}
							{/* Show tool calls: use activeToolCalls during/after streaming, or persistedToolCalls on page load */}
							{!shouldShowStreaming &&
								(activeToolCalls.length > 0 ||
									persistedToolCalls.length > 0) && (
									<div className="flex w-full gap-4 px-6 py-2">
										{/* Spacer to align with message content (avatar width) */}
										<div className="shrink-0 size-7" />
										<div className="flex-1 min-w-0">
											<ToolCallList
												toolCalls={
													activeToolCalls.length > 0
														? activeToolCalls
														: persistedToolCalls
												}
											/>
										</div>
									</div>
								)}
							<div ref={messagesEndRef} className="h-4" />
						</div>
					</ScrollArea>
				)}
			</div>
			<div className="flex-none bg-background/80 backdrop-blur z-10">
				<MessageInput threadId={threadId} onMessageSent={handleMessageSent} />
			</div>

			{/* Thread Settings Modal */}
			<ThreadSettingsModal
				threadId={threadId}
				open={settingsOpen}
				onOpenChange={setSettingsOpen}
			/>
		</div>
	);
}
