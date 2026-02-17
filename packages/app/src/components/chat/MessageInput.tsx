/**
 * MessageInput - Textarea with auto-resize and send button
 */

import { ArrowUp } from "lucide-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface MessageInputProps {
	onSend: (message: string) => void;
	disabled?: boolean;
	isStreaming?: boolean;
	placeholder?: string;
}

export function MessageInput({
	onSend,
	disabled = false,
	isStreaming = false,
	placeholder,
}: MessageInputProps) {
	const [message, setMessage] = useState("");
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	// Input is only disabled when explicitly disabled AND not streaming
	// During streaming, the input stays enabled for mid-turn steering
	const inputDisabled = disabled && !isStreaming;

	const defaultPlaceholder = isStreaming
		? "Send a message to redirect..."
		: "Message Remy...";

	// Auto-resize textarea
	useEffect(() => {
		if (textareaRef.current) {
			textareaRef.current.style.height = "auto";
			textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
		}
	}, [message]);

	const handleSend = () => {
		if (message.trim() && !inputDisabled) {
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
		<div className="relative rounded-xl border border-border bg-background shadow-sm focus-within:ring-1 focus-within:ring-ring transition-all">
			<Textarea
				ref={textareaRef}
				value={message}
				onChange={(e) => setMessage(e.target.value)}
				onKeyDown={handleKeyDown}
				placeholder={placeholder || defaultPlaceholder}
				disabled={inputDisabled}
				className="min-h-[44px] max-h-[200px] w-full resize-none border-none bg-transparent px-4 py-3 text-sm focus-visible:ring-0 placeholder:text-muted-foreground/50 shadow-none"
				rows={1}
			/>
			<div className="absolute right-2 bottom-2">
				<Button
					onClick={handleSend}
					disabled={inputDisabled || !message.trim()}
					size="icon"
					className="h-8 w-8 rounded-lg transition-all"
				>
					<ArrowUp className="h-4 w-4" />
				</Button>
			</div>
		</div>
	);
}
