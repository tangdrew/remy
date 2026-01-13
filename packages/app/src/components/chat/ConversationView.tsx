/**
 * ConversationView - Complete conversation UI with messages and input
 */

import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Message, Thread } from "@/types/thread";
import { MessageBubble } from "./MessageBubble";
import { MessageInput } from "./MessageInput";
import { StreamingIndicator } from "./StreamingIndicator";

interface ConversationViewProps {
	thread: Thread;
	messages: Message[];
	onSendMessage: (content: string) => void;
	isStreaming?: boolean;
}

export function ConversationView({
	thread,
	messages,
	onSendMessage,
	isStreaming = false,
}: ConversationViewProps) {
	const scrollRef = useRef<HTMLDivElement>(null);

	// Auto-scroll to bottom when new messages arrive
	useEffect(() => {
		if (scrollRef.current) {
			scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
		}
	});

	return (
		<div className="flex flex-col h-screen bg-background">
			{/* Header */}
			<div className="border-b border-border bg-background/50 backdrop-blur p-2 px-4 flex items-center gap-3 h-12">
				<Link to="/chat">
					<Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-muted">
						<ArrowLeft className="h-4 w-4 text-muted-foreground" />
					</Button>
				</Link>
				<div className="flex-1 min-w-0 flex items-center gap-2">
					<h1 className="font-medium text-sm truncate">{thread.title}</h1>
					<span className="text-muted-foreground text-xs">•</span>
					<p className="text-xs text-muted-foreground font-mono">
						{thread.messageCount} msgs
					</p>
				</div>
			</div>

			{/* Messages */}
			<ScrollArea className="flex-1 p-0" ref={scrollRef}>
				<div className="max-w-4xl mx-auto p-4 space-y-2">
					{messages.map((message) => (
						<MessageBubble key={message.id} message={message} />
					))}
					{isStreaming && <StreamingIndicator />}
				</div>
			</ScrollArea>

			{/* Input */}
			<div className="p-4 border-t border-border bg-background/50 backdrop-blur">
				<div className="max-w-4xl mx-auto">
					<MessageInput onSend={onSendMessage} disabled={isStreaming} />
				</div>
			</div>
		</div>
	);
}
