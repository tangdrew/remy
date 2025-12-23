import { useChat } from "@ai-sdk/react";
import { ChatInput } from "./ChatInput";
import { MessageList } from "./MessageList";

export interface ChatViewProps {
	threadId: string;
}

export function ChatView({ threadId }: ChatViewProps) {
	// AI SDK streaming - the main hook
	const {
		messages,
		input,
		setInput,
		handleSubmit,
		status,
		stop,
		addToolResult,
	} = useChat({
		id: threadId,
		api: "/api/chat",
		body: { threadId },
	});

	const handleApprove = (toolCallId: string) => {
		addToolResult({
			toolCallId,
			result: { approved: true },
		});
	};

	const handleDeny = (toolCallId: string) => {
		addToolResult({
			toolCallId,
			result: { approved: false },
		});
	};

	return (
		<div className="flex flex-col h-full">
			<div className="flex-1 overflow-auto">
				<MessageList
					messages={messages}
					isStreaming={status === "streaming"}
					onApprove={handleApprove}
					onDeny={handleDeny}
				/>
			</div>
			<ChatInput
				value={input}
				onChange={setInput}
				onSubmit={handleSubmit}
				onStop={stop}
				disabled={status === "streaming"}
				isStreaming={status === "streaming"}
			/>
		</div>
	);
}
