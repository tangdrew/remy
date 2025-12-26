/**
 * Main chat route - Composes ThreadSidebar, MessageList, and MessageInput
 */

import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { MessageInput } from "../components/MessageInput";
import { MessageList } from "../components/MessageList";
import { ThreadSidebar } from "../components/ThreadSidebar";
import { useHubEvents } from "../hooks/useHubEvents";

export const Route = createFileRoute("/")({
	component: IndexRoute,
});

function IndexRoute() {
	const [selectedThreadId, setSelectedThreadId] = useState<string | undefined>(
		undefined,
	);

	// Connect to hub SSE stream and update store
	useHubEvents();

	return (
		<div className="flex h-full w-full">
			{/* Sidebar with ThreadList */}
			<aside className="w-80 border-r border-border bg-card flex-shrink-0 h-full">
				<ThreadSidebar
					selectedThreadId={selectedThreadId}
					onSelectThread={setSelectedThreadId}
				/>
			</aside>

			{/* Main content area with messages and input */}
			<main className="flex-1 flex flex-col h-full overflow-hidden">
				{selectedThreadId ? (
					<>
						<div className="flex-1 overflow-hidden">
							<MessageList threadId={selectedThreadId} />
						</div>
						<MessageInput threadId={selectedThreadId} />
					</>
				) : (
					<div className="flex items-center justify-center h-full">
						<div className="text-center text-muted-foreground">
							<h2 className="text-2xl font-semibold mb-2">Welcome to Remy</h2>
							<p>Select a thread or create a new one to start chatting</p>
						</div>
					</div>
				)}
			</main>
		</div>
	);
}
