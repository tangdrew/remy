import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useState, useCallback, useMemo } from "react";
import { ChatInput } from "./ChatInput";
import { MessageList } from "./MessageList";

export interface ChatViewProps {
	threadId: string;
}

export function ChatView({ threadId }: ChatViewProps) {
	// Manage input state separately (AI SDK v6 doesn't provide this in useChat)
	const [input, setInput] = useState("");

	// Create transport with API endpoint
	const transport = useMemo(
		() =>
			new DefaultChatTransport({
				api: "/api/chat",
				body: { threadId },
			}),
		[threadId]
	);

	// AI SDK streaming - the main hook
	const { messages, status, stop, addToolResult, sendMessage } = useChat({
		id: threadId,
		transport,
	});

	const handleApprove = useCallback(
		(toolCallId: string) => {
			addToolResult({
				toolCallId,
				tool: "unknown", // We don't have the tool name here
				output: { approved: true },
			});
		},
		[addToolResult]
	);

	const handleDeny = useCallback(
		(toolCallId: string) => {
			addToolResult({
				toolCallId,
				tool: "unknown",
				output: { approved: false },
			});
		},
		[addToolResult]
	);

	const handleSubmit = useCallback(
		(e?: { preventDefault?: () => void }) => {
			e?.preventDefault?.();
			if (!input.trim()) return;

		sendMessage({
			role: "user",
			parts: [{ type: "text", text: input }],
		});
			setInput("");
		},
		[input, sendMessage]
	);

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
