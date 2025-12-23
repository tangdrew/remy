import type { UIMessage } from "ai";
import { Bot, Copy, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { MessageParts } from "./MessageParts";
import { StreamingIndicator } from "./StreamingIndicator";

export interface MessageListProps {
	messages: UIMessage[];
	isStreaming: boolean;
	onApprove: (toolCallId: string) => void;
	onDeny: (toolCallId: string) => void;
}

export function MessageList({
	messages,
	isStreaming,
	onApprove,
	onDeny,
}: MessageListProps) {
	const messagesEndRef = useRef<HTMLDivElement>(null);
	const previousMessageCountRef = useRef(messages.length);

	// Smooth scroll to new messages
	useEffect(() => {
		if (messages.length > previousMessageCountRef.current) {
			messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
		}
		previousMessageCountRef.current = messages.length;
	}, [messages.length]);

	return (
		<div className="space-y-6 p-4">
			{messages.map((message) => (
				<MessageItem
					key={message.id}
					message={message}
					onApprove={onApprove}
					onDeny={onDeny}
				/>
			))}
			{isStreaming && <StreamingIndicator />}
			<div ref={messagesEndRef} />
		</div>
	);
}

interface MessageItemProps {
	message: UIMessage;
	onApprove: (toolCallId: string) => void;
	onDeny: (toolCallId: string) => void;
}

function MessageItem({ message, onApprove, onDeny }: MessageItemProps) {
	const [showActions, setShowActions] = useState(false);
	const isUser = message.role === "user";
	const timestamp = message.createdAt
		? new Date(message.createdAt).toLocaleTimeString([], {
				hour: "2-digit",
				minute: "2-digit",
			})
		: "";

	const handleCopy = async () => {
		// Extract text from message parts
		const textContent = message.parts
			?.filter((part) => part.type === "text")
			.map((part) => (part as { text: string }).text)
			.join("\n");

		if (textContent) {
			await navigator.clipboard.writeText(textContent);
		}
	};

	return (
		<article
			className={cn("flex gap-3 group", isUser && "flex-row-reverse")}
			onMouseEnter={() => setShowActions(true)}
			onMouseLeave={() => setShowActions(false)}
			onFocus={() => setShowActions(true)}
			onBlur={() => setShowActions(false)}
		>
			{/* Avatar */}
			<Avatar className="size-8 shrink-0">
				<AvatarFallback
					className={cn(
						isUser
							? "bg-primary text-primary-foreground"
							: "bg-blue-500 text-white",
					)}
				>
					{isUser ? <User className="size-4" /> : <Bot className="size-4" />}
				</AvatarFallback>
			</Avatar>

			{/* Message content */}
			<div
				className={cn("flex-1 min-w-0", isUser && "flex flex-col items-end")}
			>
				<div
					className={cn(
						"rounded-lg p-3 max-w-[85%]",
						isUser
							? "bg-primary text-primary-foreground"
							: "bg-muted text-foreground",
					)}
				>
					<MessageContent
						message={message}
						onApprove={onApprove}
						onDeny={onDeny}
					/>
				</div>

				{/* Timestamp and actions */}
				<div
					className={cn(
						"flex items-center gap-2 mt-1 transition-opacity",
						showActions ? "opacity-100" : "opacity-0",
					)}
				>
					{timestamp && (
						<span className="text-xs text-muted-foreground">{timestamp}</span>
					)}
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant="ghost"
								size="icon-sm"
								onClick={handleCopy}
								className="size-6"
							>
								<Copy className="size-3" />
							</Button>
						</TooltipTrigger>
						<TooltipContent>Copy message</TooltipContent>
					</Tooltip>
				</div>
			</div>
		</article>
	);
}

/**
 * Renders message content, handling both parts-based and content-based messages
 */
function MessageContent({
	message,
	onApprove,
	onDeny,
}: {
	message: UIMessage;
	onApprove: (toolCallId: string) => void;
	onDeny: (toolCallId: string) => void;
}) {
	// UIMessage always has parts in AI SDK v6
	if (message.parts && message.parts.length > 0) {
		return (
			<MessageParts
				parts={message.parts}
				onApprove={onApprove}
				onDeny={onDeny}
			/>
		);
	}

	// Nothing to render
	return null;
}
