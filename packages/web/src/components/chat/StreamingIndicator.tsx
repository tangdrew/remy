export function StreamingIndicator() {
	return (
		<div className="flex items-center gap-2 text-muted-foreground px-4">
			<span className="flex gap-1">
				<span
					className="animate-bounce inline-block"
					style={{ animationDelay: "0ms" }}
				>
					●
				</span>
				<span
					className="animate-bounce inline-block"
					style={{ animationDelay: "150ms" }}
				>
					●
				</span>
				<span
					className="animate-bounce inline-block"
					style={{ animationDelay: "300ms" }}
				>
					●
				</span>
			</span>
			<span className="text-sm">Thinking</span>
		</div>
	);
}
