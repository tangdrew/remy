import { Loader2, ArrowUp } from "lucide-react";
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
			// Reset height
			if (textareaRef.current) {
				textareaRef.current.style.height = "auto";
			}
			onMessageSent?.();
		} catch (error) {
			console.error("Failed to send message:", error);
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
		<div className={cn("px-6 py-6 pb-8", className)}>
			<div className="relative flex flex-col w-full max-w-3xl mx-auto bg-muted/40 border border-border/50 rounded-xl focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary/50 transition-all duration-200">
				<Textarea
					ref={textareaRef}
					value={content}
					onChange={(e) => setContent(e.target.value)}
					onKeyDown={handleKeyDown}
					placeholder="Message Remy..."
					disabled={isSending}
					className={cn(
						"w-full resize-none min-h-[52px] max-h-[200px] overflow-y-auto",
						"border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0",
						"px-4 py-3.5 pr-12 text-sm",
						"disabled:opacity-50",
						"placeholder:text-muted-foreground/70"
					)}
					rows={1}
				/>
				
				<div className="absolute right-2 bottom-2">
					<button
						onClick={handleSend}
						disabled={isDisabled}
						type="button"
						className={cn(
							"inline-flex h-8 w-8 items-center justify-center rounded-lg",
							isDisabled 
								? "bg-transparent text-muted-foreground" 
								: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90",
							"transition-all duration-200",
							"focus:outline-none focus:ring-2 focus:ring-primary/50",
						)}
						aria-label="Send message"
					>
						{isSending ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<ArrowUp className="h-4 w-4" />
						)}
					</button>
				</div>
			</div>
			
			<div className="mt-2 text-center">
				<p className="text-[10px] text-muted-foreground/60">
					Remy can make mistakes. Please verify important information.
				</p>
			</div>
		</div>
	);
}
