/**
 * MessageBubble - Role-based message display with tool calls
 */

import { formatDistanceToNow } from "date-fns";
import { Bot, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { Message } from "@/types/thread";
import { ToolUseCard } from "./ToolUseCard";

interface MessageBubbleProps {
	message: Message;
}

export function MessageBubble({ message }: MessageBubbleProps) {
	const isUser = message.role === "user";

	return (
		<div className="group flex gap-4 py-3 px-2 -mx-2 hover:bg-muted/30 rounded-lg transition-colors">
			<div
				className={`flex-shrink-0 w-6 h-6 rounded-sm mt-0.5 flex items-center justify-center ${
					isUser
						? "bg-primary text-primary-foreground"
						: "bg-muted text-muted-foreground"
				}`}
			>
				{isUser ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
			</div>

			<div className="flex-1 min-w-0 space-y-1">
				<div className="flex items-center gap-2">
					<span className="text-sm font-medium">
						{isUser ? "User" : "Remy"}
					</span>
					<span className="text-[10px] text-muted-foreground font-mono">
						{formatDistanceToNow(message.timestamp, { addSuffix: true })}
					</span>
				</div>

				<div className="text-sm leading-relaxed whitespace-pre-wrap break-words text-foreground/90">
					{message.content}
				</div>

				{message.toolCalls && message.toolCalls.length > 0 && (
					<div className="space-y-2 mt-2 pt-2 border-t border-dashed border-border/50">
						{message.toolCalls.map((toolCall) => (
							<ToolUseCard key={toolCall.id} toolCall={toolCall} />
						))}
					</div>
				)}
			</div>
		</div>
	);
}
