import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ChatInputProps {
	value: string;
	onChange: (value: string) => void;
	onSubmit: (event: FormEvent<HTMLFormElement>) => void;
	onStop: () => void;
	disabled: boolean;
	isStreaming: boolean;
}

export function ChatInput({
	value,
	onChange,
	onSubmit,
	onStop,
	disabled,
	isStreaming,
}: ChatInputProps) {
	return (
		<form onSubmit={onSubmit} className="border-t p-4 flex gap-2 bg-background">
			<input
				value={value}
				onChange={(e) => onChange(e.target.value)}
				placeholder="Type a message..."
				disabled={disabled}
				className={cn(
					"flex-1 px-3 py-2 rounded-md border bg-background",
					"focus:outline-none focus:ring-2 focus:ring-ring focus:border-ring",
					"disabled:opacity-50 disabled:cursor-not-allowed",
					"placeholder:text-muted-foreground",
				)}
			/>
			{isStreaming ? (
				<Button type="button" onClick={onStop} variant="destructive">
					Stop
				</Button>
			) : (
				<Button type="submit" disabled={!value.trim()}>
					Send
				</Button>
			)}
		</form>
	);
}
