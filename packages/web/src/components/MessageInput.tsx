import { Loader2, Send } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { sendMessage } from "../lib/hub-client";
import { cn } from "../lib/utils";
import { Textarea } from "./ui/textarea";

interface MessageInputProps {
	threadId: string;
	className?: string;
	onMessageSent?: () => void;
}

export function MessageInput({
	threadId,
	className,
	onMessageSent,
}: MessageInputProps) {
	const [content, setContent] = useState("");
	const [isSending, setIsSending] = useState(false);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	// Auto-resize textarea with max height
	useEffect(() => {
		const textarea = textareaRef.current;
		if (textarea) {
			textarea.style.height = "auto";
			const newHeight = Math.min(textarea.scrollHeight, 200); // max 200px
			textarea.style.height = `${newHeight}px`;
		}
	}, [content]);

	const handleSend = async () => {
		if (!content.trim() || isSending) return;

		setIsSending(true);
		try {
			await sendMessage(content.trim(), threadId);
			setContent("");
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
		// Enter to send, Shift+Enter for newline
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSend();
		}
	};

	const isDisabled = !content.trim() || isSending;

	return (
		<div
			className={cn(
				"flex items-end gap-2 p-4 border-t border-border/50",
				className,
			)}
		>
			<Textarea
				ref={textareaRef}
				value={content}
				onChange={(e) => setContent(e.target.value)}
				onKeyDown={handleKeyDown}
				placeholder="Type your message... (Shift+Enter for newline)"
				disabled={isSending}
				className={cn(
					"flex-1 resize-none min-h-[44px] max-h-[200px] overflow-y-auto",
					"focus-visible:ring-primary/50 focus-visible:border-primary",
					"transition-all duration-200",
					isSending && "opacity-50",
				)}
				rows={1}
			/>
			<button
				onClick={handleSend}
				disabled={isDisabled}
				type="button"
				className={cn(
					"inline-flex h-11 w-11 items-center justify-center rounded-lg",
					"bg-primary text-primary-foreground",
					"transition-all duration-200",
					"hover:bg-primary/90 hover:scale-105",
					"focus:outline-none focus:ring-2 focus:ring-primary/50 focus:ring-offset-2",
					"disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100",
					"active:scale-95",
				)}
				aria-label="Send message"
			>
				{isSending ? (
					<Loader2 className="h-4 w-4 animate-spin" />
				) : (
					<Send className="h-4 w-4" />
				)}
			</button>
		</div>
	);
}
