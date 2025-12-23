import type { Message } from "ai";
import { MessageParts } from "./MessageParts";
import { StreamingIndicator } from "./StreamingIndicator";

export interface MessageListProps {
	messages: Message[];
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
						<MessageParts
							parts={message.parts || []}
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
