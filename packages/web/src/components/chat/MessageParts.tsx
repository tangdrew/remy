import type { MessagePart } from "ai";
import { cn } from "~/lib/utils";

export interface MessagePartsProps {
	parts: MessagePart[];
	onApprove: (toolCallId: string) => void;
	onDeny: (toolCallId: string) => void;
}

export function MessageParts({ parts }: MessagePartsProps) {
	if (!parts || parts.length === 0) {
		return null;
	}

	return (
		<>
			{parts.map((part) => {
				// Generate a stable key based on part content
				const partKey =
					part.type === "text"
						? `text-${part.text?.slice(0, 50)}`
						: part.type === "tool-call"
							? `tool-call-${part.toolCallId}`
							: `tool-result-${part.toolCallId}`;

				switch (part.type) {
					case "text":
						return (
							<p key={partKey} className="whitespace-pre-wrap">
								{part.text}
							</p>
						);

					case "tool-call":
						return (
							<div
								key={partKey}
								className={cn(
									"border rounded-md p-3 my-2",
									"bg-background/50 dark:bg-background/30",
								)}
							>
								<div className="flex items-center justify-between mb-2">
									<p className="font-mono text-sm font-medium">
										{part.toolName}
									</p>
									{part.state === "call" && (
										<span className="text-xs text-muted-foreground">
											Calling...
										</span>
									)}
									{part.state === "result" && (
										<span className="text-xs text-green-600 dark:text-green-400">
											✓ Complete
										</span>
									)}
									{part.state === "partial-call" && (
										<span className="text-xs text-muted-foreground animate-pulse">
											Preparing...
										</span>
									)}
								</div>

								{part.args && (
									<pre className="text-xs text-muted-foreground overflow-x-auto">
										{JSON.stringify(part.args, null, 2)}
									</pre>
								)}

								{part.result && (
									<div className="mt-2 pt-2 border-t">
										<p className="text-xs font-medium mb-1">Result:</p>
										<pre className="text-xs text-muted-foreground overflow-x-auto">
											{typeof part.result === "string"
												? part.result
												: JSON.stringify(part.result, null, 2)}
										</pre>
									</div>
								)}
							</div>
						);

					case "tool-result":
						return (
							<div
								key={partKey}
								className={cn(
									"border rounded-md p-3 my-2",
									"bg-background/50 dark:bg-background/30",
								)}
							>
								<p className="text-xs font-medium mb-1">Tool Result:</p>
								<pre className="text-xs text-muted-foreground overflow-x-auto">
									{typeof part.result === "string"
										? part.result
										: JSON.stringify(part.result, null, 2)}
								</pre>
							</div>
						);

					default:
						return null;
				}
			})}
		</>
	);
}
