/**
 * StreamingIndicator - Animated dots for streaming responses
 */

export function StreamingIndicator() {
	return (
		<div className="flex items-center gap-1 px-4 py-2">
			<div className="flex gap-1">
				<div
					className="h-2 w-2 rounded-full bg-muted-foreground animate-bounce"
					style={{ animationDelay: "0ms", animationDuration: "1s" }}
				/>
				<div
					className="h-2 w-2 rounded-full bg-muted-foreground animate-bounce"
					style={{ animationDelay: "150ms", animationDuration: "1s" }}
				/>
				<div
					className="h-2 w-2 rounded-full bg-muted-foreground animate-bounce"
					style={{ animationDelay: "300ms", animationDuration: "1s" }}
				/>
			</div>
			<span className="text-sm text-muted-foreground ml-2">
				Agent is thinking...
			</span>
		</div>
	);
}
