/**
 * MessageBubble - Individual message display with role-based styling
 */

import type { Message } from "@remy/core";
import { Bot, User } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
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
		dateStyle: "medium",
		timeStyle: "short",
	});

	return (
		<div
			className={cn(
				"group flex w-full gap-3 px-4 py-3 transition-colors hover:bg-muted/30",
				isUser && "flex-row-reverse",
			)}
		>
			{/* Avatar */}
			<Avatar className="size-8 shrink-0">
				<AvatarFallback
					className={cn(
						"bg-muted text-muted-foreground",
						isUser && "bg-primary/10 text-primary",
						!isUser && !isSystem && "bg-accent text-accent-foreground",
					)}
				>
					{isUser ? <User className="size-4" /> : <Bot className="size-4" />}
				</AvatarFallback>
			</Avatar>

			{/* Message content */}
			<div
				className={cn("flex-1 min-w-0", isUser && "flex flex-col items-end")}
			>
				{/* Role label with timestamp tooltip */}
				<Tooltip>
					<TooltipTrigger asChild>
						<div
							className={cn(
								"mb-1 text-xs font-medium text-muted-foreground",
								isUser && "text-right",
							)}
						>
							{isUser ? "You" : isSystem ? "System" : "Assistant"}
						</div>
					</TooltipTrigger>
					<TooltipContent>
						<p>{timestamp}</p>
					</TooltipContent>
				</Tooltip>

				{/* Message body */}
				<div
					className={cn(
						"max-w-full text-sm text-foreground",
						isSystem && "italic text-muted-foreground",
					)}
				>
					{isSystem ? (
						// System messages as plain text
						<p className="leading-relaxed">{message.content}</p>
					) : (
						// User and assistant messages as markdown
						<Markdown>{message.content}</Markdown>
					)}
				</div>
			</div>
		</div>
	);
}
