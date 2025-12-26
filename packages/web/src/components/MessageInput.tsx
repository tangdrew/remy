import { Send } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { sendCommand } from "../lib/hub-client";
import { cn } from "../lib/utils";

interface MessageInputProps {
	threadId: string;
	className?: string;
	onMessageSent?: () => void;
}

export function MessageInput({ threadId, className, onMessageSent }: MessageInputProps) {
	const [content, setContent] = useState("");
	const [isSending, setIsSending] = useState(false);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	// Auto-grow textarea
	useEffect(() => {
		const textarea = textareaRef.current;
		if (textarea) {
			textarea.style.height = "auto";
			textarea.style.height = `${textarea.scrollHeight}px`;
		}
	});

	const handleSend = async () => {
		if (!content.trim() || isSending) return;

		setIsSending(true);
		try {
			await sendCommand({
				type: "send_message",
				payload: {
					threadId,
					content: content.trim(),
				},
			});
			setContent("");
			// Notify parent that message was sent (for refetching)
			onMessageSent?.();
		} catch (error) {
			console.error("Failed to send message:", error);
			// TODO: Show error toast notification
		} finally {
			setIsSending(false);
			textareaRef.current?.focus();
		}
	};

	const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		// Cmd/Ctrl + Enter to send
		if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
			e.preventDefault();
			handleSend();
		}
	};

	const isDisabled = !content.trim() || isSending;

	return (
		<div className={cn("flex items-end gap-2 p-4 border-t", className)}>
			<textarea
				ref={textareaRef}
				value={content}
				onChange={(e) => setContent(e.target.value)}
				onKeyDown={handleKeyDown}
				placeholder="Type your message... (Cmd/Ctrl+Enter to send)"
				disabled={isSending}
				className={cn(
					"flex-1 resize-none rounded-lg border bg-background px-3 py-2",
					"min-h-[44px] max-h-[200px] overflow-y-auto",
					"placeholder:text-muted-foreground",
					"focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
					"disabled:cursor-not-allowed disabled:opacity-50",
				)}
				rows={1}
			/>
			<button
				onClick={handleSend}
				disabled={isDisabled}
				type="button"
				className={cn(
					"inline-flex h-11 items-center justify-center rounded-lg px-4",
					"bg-primary text-primary-foreground font-medium",
					"transition-colors hover:bg-primary/90",
					"focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
					"disabled:cursor-not-allowed disabled:opacity-50",
				)}
				aria-label="Send message"
			>
				<Send className="h-4 w-4" />
			</button>
		</div>
	);
}
