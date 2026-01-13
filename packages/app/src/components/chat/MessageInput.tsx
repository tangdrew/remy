/**
 * MessageInput - Textarea with auto-resize and send button
 */

import { Send } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface MessageInputProps {
	onSend: (message: string) => void;
	disabled?: boolean;
	placeholder?: string;
}

export function MessageInput({
	onSend,
	disabled = false,
	placeholder = "Type a message... (Shift+Enter for new line, Enter to send)",
}: MessageInputProps) {
	const [message, setMessage] = useState("");
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	// Auto-resize textarea
	useEffect(() => {
		if (textareaRef.current) {
			textareaRef.current.style.height = "auto";
			textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
		}
	});

	const handleSend = () => {
		if (message.trim() && !disabled) {
			onSend(message.trim());
			setMessage("");
		}
	};

	const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSend();
		}
	};

	return (
		<div className="flex gap-2 items-end">
			<Textarea
				ref={textareaRef}
				value={message}
				onChange={(e) => setMessage(e.target.value)}
				onKeyDown={handleKeyDown}
				placeholder={placeholder}
				disabled={disabled}
				className="min-h-[44px] max-h-[200px] resize-none py-3 text-sm bg-background border-border focus:ring-1 focus:ring-ring"
				rows={1}
			/>
			<Button
				onClick={handleSend}
				disabled={disabled || !message.trim()}
				size="icon"
				className="flex-shrink-0 h-[44px] w-[44px]"
			>
				<Send className="h-4 w-4" />
			</Button>
		</div>
	);
}
