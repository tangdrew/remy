/**
 * StreamingIndicator - Animated indicator shown during message streaming
 * Simple pulsing dots animation to indicate AI is thinking/responding
 */

import { cn } from "@/lib/utils";

interface StreamingIndicatorProps {
	className?: string;
}

/**
 * StreamingIndicator - Animated dots for loading/thinking state
 *
 * Simple interface: just shows animated dots
 * Deep implementation: CSS animations, accessibility labels
 */
export function StreamingIndicator({ className }: StreamingIndicatorProps) {
	return (
		<output
			className={cn("flex items-center gap-1", className)}
			aria-label="Streaming response"
		>
			<span className="sr-only">Streaming response...</span>
			<div className="flex gap-1">
				<span className="size-2 animate-bounce rounded-full bg-primary [animation-delay:-0.3s]" />
				<span className="size-2 animate-bounce rounded-full bg-primary [animation-delay:-0.15s]" />
				<span className="size-2 animate-bounce rounded-full bg-primary" />
			</div>
		</output>
	);
}
