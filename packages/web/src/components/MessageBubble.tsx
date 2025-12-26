/**
 * MessageBubble - Individual message display with role-based styling
 */

import type { Message } from "@remy/core";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "../lib/utils";

interface MessageBubbleProps {
	message: Message;
}

export function MessageBubble({ message }: MessageBubbleProps) {
	const isUser = message.role === "user";
	const isSystem = message.role === "system";

	return (
		<div
			className={cn(
				"flex w-full mb-4",
				isUser ? "justify-end" : "justify-start",
			)}
		>
			<div
				className={cn(
					"max-w-[80%] rounded-lg px-4 py-3 shadow-sm",
					isUser && "bg-blue-500 text-white dark:bg-blue-600",
					!isUser &&
						!isSystem &&
						"bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-gray-100",
					isSystem &&
						"bg-muted text-muted-foreground italic border border-border",
				)}
			>
				<div
					className={cn(
						"prose prose-sm max-w-none",
						isUser && "prose-invert",
						!isUser && "dark:prose-invert",
					)}
				>
					<ReactMarkdown remarkPlugins={[remarkGfm]}>
						{message.content}
					</ReactMarkdown>
				</div>
				<div
					className={cn(
						"text-xs mt-2 opacity-70",
						isUser ? "text-right" : "text-left",
					)}
				>
					{new Date(message.createdAt).toLocaleTimeString([], {
						hour: "2-digit",
						minute: "2-digit",
					})}
				</div>
			</div>
		</div>
	);
}
