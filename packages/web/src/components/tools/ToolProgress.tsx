interface ToolProgressProps {
	progress: number;
	message?: string;
}

export function ToolProgress({ progress, message }: ToolProgressProps) {
	return (
		<div className="space-y-1">
			<div className="h-2 bg-muted rounded-full overflow-hidden">
				<div
					className="h-full bg-primary transition-all duration-300"
					style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
				/>
			</div>
			{message && <p className="text-xs text-muted-foreground">{message}</p>}
		</div>
	);
}
