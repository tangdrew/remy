import type { UIMessage } from "ai";
import { MessageParts } from "./MessageParts";
import { StreamingIndicator } from "./StreamingIndicator";

export interface MessageListProps {
	messages: UIMessage[];
	isStreaming: boolean;
	onApprove: (toolCallId: string) => void;
	onDeny: (toolCallId: string) => void;
}

export function MessageList({
	messages,
	isStreaming,
	onApprove,
	onDeny,
}: MessageListProps) {
	return (
		<div className="space-y-4 p-4">
			{messages.map((message) => (
				<div
					key={message.id}
					className={`flex ${
						message.role === "user" ? "justify-end" : "justify-start"
					}`}
				>
					<div
						className={`max-w-[80%] rounded-lg p-3 ${
							message.role === "user"
								? "bg-primary text-primary-foreground"
								: "bg-muted"
						}`}
					>
						<MessageContent
							message={message}
							onApprove={onApprove}
							onDeny={onDeny}
						/>
					</div>
				</div>
			))}
			{isStreaming && <StreamingIndicator />}
		</div>
	);
}

/**
 * Renders message content, handling both parts-based and content-based messages
 */
function MessageContent({
	message,
	onApprove,
	onDeny,
}: {
	message: UIMessage;
	onApprove: (toolCallId: string) => void;
	onDeny: (toolCallId: string) => void;
}) {
	// UIMessage always has parts in AI SDK v6
	if (message.parts && message.parts.length > 0) {
		return (
			<MessageParts parts={message.parts} onApprove={onApprove} onDeny={onDeny} />
		);
	}

	// Nothing to render
	return null;
}
