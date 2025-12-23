import type { UIDataTypes, UIMessagePart, UITools } from "ai";
import { cn } from "@/lib/utils";
import { Markdown } from "./Markdown";

// Use default type parameters for UIMessagePart
type AnyMessagePart = UIMessagePart<UIDataTypes, UITools>;

export interface MessagePartsProps {
	parts: AnyMessagePart[];
	onApprove: (toolCallId: string) => void;
	onDeny: (toolCallId: string) => void;
}

export function MessageParts({ parts }: MessagePartsProps) {
	if (!parts || parts.length === 0) {
		return null;
	}

	return (
		<>
			{parts.map((part, index) => {
				// Generate a stable key based on part content
				const partKey = getPartKey(part, index);

				switch (part.type) {
					case "text":
						return <Markdown key={partKey} content={part.text} />;

					case "reasoning":
						return (
							<div
								key={partKey}
								className={cn(
									"border-l-2 border-blue-400 pl-3 my-2 italic",
									"text-muted-foreground text-sm",
								)}
							>
								<p className="text-xs font-medium mb-1 not-italic">
									Thinking...
								</p>
								<p className="whitespace-pre-wrap">{part.text}</p>
							</div>
						);

					case "file":
						return (
							<div key={partKey} className="my-2">
								<p className="text-xs text-muted-foreground">
									File: {part.mediaType}
									{part.filename && ` (${part.filename})`}
								</p>
							</div>
						);

					case "source-url":
						return (
							<a
								key={partKey}
								href={part.url}
								target="_blank"
								rel="noopener noreferrer"
								className="text-sm text-blue-500 hover:underline block my-1"
							>
								{part.title || part.url}
							</a>
						);

					case "source-document":
						return (
							<div
								key={partKey}
								className="border rounded p-2 my-2 text-xs bg-muted/50"
							>
								<p className="font-medium">{part.title || "Document"}</p>
								<p className="text-muted-foreground truncate">
									{part.sourceId}
								</p>
							</div>
						);

					case "step-start":
						return (
							<div
								key={partKey}
								className="text-xs text-muted-foreground border-t pt-2 mt-2"
							>
								Step started
							</div>
						);

					case "dynamic-tool":
						// Dynamic tool invocation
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
									{part.state === "input-available" && (
										<span className="text-xs text-muted-foreground">
											Calling...
										</span>
									)}
									{part.state === "output-available" && (
										<span className="text-xs text-green-600 dark:text-green-400">
											✓ Complete
										</span>
									)}
									{part.state === "input-streaming" && (
										<span className="text-xs text-muted-foreground animate-pulse">
											Preparing...
										</span>
									)}
								</div>

								{part.input !== undefined && part.input !== null && (
									<pre className="text-xs text-muted-foreground overflow-x-auto">
										{String(JSON.stringify(part.input, null, 2))}
									</pre>
								)}

								{part.state === "output-available" &&
									part.output !== undefined &&
									part.output !== null && (
										<div className="mt-2 pt-2 border-t">
											<p className="text-xs font-medium mb-1">Result:</p>
											<pre className="text-xs text-muted-foreground overflow-x-auto">
												{typeof part.output === "string"
													? part.output
													: String(JSON.stringify(part.output, null, 2))}
											</pre>
										</div>
									)}
							</div>
						);

					default:
						// Handle typed tool parts (tool-*)
						if (
							typeof part.type === "string" &&
							part.type.startsWith("tool-")
						) {
							const toolPart = part as {
								type: string;
								toolCallId: string;
								toolName?: string;
								state?: string;
								input?: unknown;
								output?: unknown;
							};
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
											{toolPart.type.replace("tool-", "")}
										</p>
										{toolPart.state === "input-available" && (
											<span className="text-xs text-muted-foreground">
												Calling...
											</span>
										)}
										{toolPart.state === "output-available" && (
											<span className="text-xs text-green-600 dark:text-green-400">
												✓ Complete
											</span>
										)}
									</div>

									{toolPart.input !== undefined && toolPart.input !== null && (
										<pre className="text-xs text-muted-foreground overflow-x-auto">
											{String(JSON.stringify(toolPart.input, null, 2))}
										</pre>
									)}

									{toolPart.state === "output-available" &&
										toolPart.output !== undefined &&
										toolPart.output !== null && (
											<div className="mt-2 pt-2 border-t">
												<p className="text-xs font-medium mb-1">Result:</p>
												<pre className="text-xs text-muted-foreground overflow-x-auto">
													{typeof toolPart.output === "string"
														? toolPart.output
														: String(JSON.stringify(toolPart.output, null, 2))}
												</pre>
											</div>
										)}
								</div>
							);
						}
						return null;
				}
			})}
		</>
	);
}

function getPartKey(part: AnyMessagePart, index: number): string {
	switch (part.type) {
		case "text":
			return `text-${index}-${part.text?.slice(0, 20)}`;
		case "reasoning":
			return `reasoning-${index}`;
		case "file":
			return `file-${index}`;
		case "source-url":
			return `source-url-${part.url}`;
		case "source-document":
			return `source-doc-${part.sourceId}`;
		case "step-start":
			return `step-${index}`;
		case "dynamic-tool":
			return `dynamic-tool-${part.toolCallId}`;
		default:
			// Handle typed tool parts
			if (typeof part.type === "string" && part.type.startsWith("tool-")) {
				const toolPart = part as { toolCallId?: string };
				return `tool-${toolPart.toolCallId || index}`;
			}
			return `part-${index}`;
	}
}
