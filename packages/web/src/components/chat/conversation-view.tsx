/**
 * ConversationView - Full conversation interface for a thread
 * Combines message list, auto-scroll, and input in one unified component
 * Features smart auto-scroll that respects user scrolling behavior
 */

import { Link } from "@tanstack/react-router";
import { ChevronLeft, MessageCircle, Settings } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { useMediaQuery } from "@/hooks/use-media-query";
import { queries, useQuery } from "../../store/zero";
import { ThreadSettingsModal } from "../ThreadSettingsModal";
import { MessageBubble } from "./message-bubble";
import { MessageInput } from "./message-input";

interface ConversationViewProps {
	threadId: string;
	className?: string;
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
 * ConversationView - Complete chat interface with messages and input
 *
 * Simple interface: Just pass threadId
 * Deep implementation: Real-time sync, auto-scroll, streaming, mobile responsive
 */
export function ConversationView({ threadId }: ConversationViewProps) {
	// Use Zero for real-time message sync
	const [messages] = useQuery(queries.messages.byThread({ threadId }));

	const [settingsOpen, setSettingsOpen] = useState(false);
	const messagesEndRef = useRef<HTMLDivElement>(null);
	const scrollAreaRef = useRef<HTMLDivElement>(null);
	const [userHasScrolledUp, setUserHasScrolledUp] = useState(false);
	const previousMessageCount = useRef(0);
	const isMobile = !useMediaQuery("(min-width: 768px)");

	// Zero handles real-time sync automatically, no manual loading needed
	const isLoading = messages === undefined;

	// Safe access to messages array (may be undefined while loading)
	const messageList = messages || [];

	// Reset scroll state on thread change
	useEffect(() => {
		setUserHasScrolledUp(false);
		previousMessageCount.current = 0;
	}, []);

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
	}, []);

	// Smart auto-scroll: scroll to bottom on new messages
	useEffect(() => {
		if (messageList.length === 0) return;

		// Scroll to bottom if:
		// 1. New messages arrived (count increased)
		// 2. User hasn't scrolled up (initial load or staying at bottom)
		const hasNewMessages = messageList.length > previousMessageCount.current;
		previousMessageCount.current = messageList.length;

		if ((hasNewMessages && !userHasScrolledUp) || !userHasScrolledUp) {
			// Small timeout to ensure DOM is updated
			setTimeout(() => {
				messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
			}, 100);
		}
	}, [messageList, userHasScrolledUp]);

	// Handle message sent - Zero syncs automatically
	const handleMessageSent = () => {
		// User just sent a message, so force scroll to bottom
		setUserHasScrolledUp(false);
	};

	return (
		<div className="flex h-full flex-col overflow-hidden">
			{/* Header - Mobile */}
			{isMobile && (
				<div className="z-20 flex h-14 shrink-0 items-center justify-between border-b border-border/40 bg-background/95 px-2 backdrop-blur">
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
						<span className="text-sm font-semibold">Thread</span>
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

			{/* Header - Desktop */}
			{!isMobile && (
				<div className="z-20 flex h-12 shrink-0 items-center justify-end border-b border-border/40 bg-background/95 px-4 backdrop-blur">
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

			{/* Messages area */}
			<div className="relative flex-1 min-h-0 overflow-hidden">
				{isLoading ? (
					<div className="flex h-full flex-col overflow-y-auto py-2">
						<MessageSkeleton />
						<MessageSkeleton />
						<MessageSkeleton />
					</div>
				) : messageList.length === 0 ? (
					<EmptyState />
				) : (
					<ScrollArea ref={scrollAreaRef} className="h-full w-full">
						<div
							className="mx-auto flex max-w-3xl flex-col pb-4"
							style={{ minHeight: "100%" }}
						>
							{messageList.map((message) => (
								<MessageBubble key={message.id} message={message} />
							))}
							<div ref={messagesEndRef} className="h-4" />
						</div>
					</ScrollArea>
				)}
			</div>

			{/* Input area */}
			<div className="z-10 flex-none bg-background/80 backdrop-blur">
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
