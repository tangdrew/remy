import type { FormEvent, KeyboardEvent } from "react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export interface ChatInputProps {
	value: string;
	onChange: (value: string) => void;
	onSubmit: (event: FormEvent<HTMLFormElement>) => void;
	onStop: () => void;
	disabled: boolean;
	isStreaming: boolean;
}

const MAX_HEIGHT = 200;
const MAX_CHARS = 4000;

export function ChatInput({
	value,
	onChange,
	onSubmit,
	onStop,
	disabled,
	isStreaming,
}: ChatInputProps) {
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	// Handle input change with auto-resize
	const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
		const textarea = e.target;
		
		// Update value
		onChange(textarea.value);
		
		// Auto-resize: reset height then set to scrollHeight
		textarea.style.height = "auto";
		const newHeight = Math.min(textarea.scrollHeight, MAX_HEIGHT);
		textarea.style.height = `${newHeight}px`;
	};

	// Handle keyboard shortcuts
	const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		// Enter without Shift = submit
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			
			// Only submit if there's content and not disabled
			if (value.trim() && !disabled && !isStreaming) {
				// Create a synthetic form event
				const form = e.currentTarget.form;
				if (form) {
					const syntheticEvent = new Event("submit", {
						bubbles: true,
						cancelable: true,
					}) as unknown as FormEvent<HTMLFormElement>;
					onSubmit(syntheticEvent);
				}
			}
		}
		// Shift+Enter = newline (default behavior, no preventDefault)
	};

	const characterCount = value.length;
	const isOverLimit = characterCount > MAX_CHARS;
	const showCount = characterCount > MAX_CHARS * 0.8; // Show when 80% full

	return (
		<form 
			onSubmit={onSubmit} 
			className="border-t p-4 bg-background"
		>
			<div className="flex gap-2 items-end">
				<div className="flex-1 relative">
					<Textarea
						ref={textareaRef}
						value={value}
						onChange={handleChange}
						onKeyDown={handleKeyDown}
						placeholder="Type a message... (Shift+Enter for newline)"
						disabled={disabled}
						className={cn(
							"min-h-[44px] max-h-[200px] resize-none",
							"transition-[border-color,box-shadow] duration-200 ease-in-out",
							"focus-visible:border-ring focus-visible:ring-ring/50",
							"disabled:opacity-50 disabled:cursor-not-allowed",
							"placeholder:text-muted-foreground",
							isOverLimit && "border-destructive focus-visible:border-destructive focus-visible:ring-destructive/50"
						)}
						aria-label="Message input"
						aria-invalid={isOverLimit}
					/>
					{showCount && (
						<div 
							className={cn(
								"absolute bottom-2 right-2 text-xs tabular-nums",
								"transition-colors duration-150",
								isOverLimit ? "text-destructive font-medium" : "text-muted-foreground"
							)}
							aria-live="polite"
						>
							{characterCount}/{MAX_CHARS}
						</div>
					)}
				</div>
				{isStreaming ? (
					<Button 
						type="button" 
						onClick={onStop} 
						variant="destructive"
						className="shrink-0"
					>
						Stop
					</Button>
				) : (
					<Button 
						type="submit" 
						disabled={!value.trim() || disabled || isOverLimit}
						className="shrink-0"
					>
						Send
					</Button>
				)}
			</div>
		</form>
	);
}
