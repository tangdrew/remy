/**
 * MessageBubble - Individual message display with role-based styling
 */

import type { Message } from "@remy/core";
import { Bot, Sparkles, User } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { Markdown } from "./Markdown";

interface MessageBubbleProps {
	message: Message;
}

export function MessageBubble({ message }: MessageBubbleProps) {
	const isUser = message.role === "user";
	const isSystem = message.role === "system";

	// Format timestamp
	const timestamp = new Date(message.createdAt).toLocaleString(undefined, {
		hour: "numeric",
		minute: "numeric",
	});

	if (isSystem) {
		return (
			<div className="flex w-full justify-center py-4">
				<div className="text-xs text-muted-foreground bg-accent/30 px-3 py-1 rounded-full border border-border/50">
					{message.content}
				</div>
			</div>
		);
	}

	return (
		<div
			className={cn(
				"group flex w-full gap-4 px-6 py-6 transition-colors hover:bg-card/30",
				// No row-reverse, keep linear document flow
			)}
		>
			{/* Avatar column */}
			<div className="flex-shrink-0 pt-1">
				<Avatar
					className={cn(
						"size-7 border border-border/50 shadow-sm",
						isUser ? "bg-muted" : "bg-primary/10",
					)}
				>
					<AvatarFallback
						className={cn(
							"text-[10px] font-medium",
							isUser ? "text-muted-foreground" : "text-primary",
						)}
					>
						{isUser ? (
							<User className="size-4" />
						) : (
							<Sparkles className="size-4" />
						)}
					</AvatarFallback>
				</Avatar>
			</div>

			{/* Content column */}
			<div className="flex-1 min-w-0 space-y-1">
				<div className="flex items-center gap-2">
					<span className="text-xs font-semibold text-foreground/80">
						{isUser ? "You" : "Remy"}
					</span>
					<span className="text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity">
						{timestamp}
					</span>
				</div>

				<div className="text-sm leading-relaxed text-foreground/90 markdown-content">
					<Markdown>{message.content}</Markdown>
				</div>
			</div>
		</div>
	);
}
