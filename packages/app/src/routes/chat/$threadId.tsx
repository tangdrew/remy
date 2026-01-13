/**
 * /chat/$threadId route - Conversation view
 */

import { createFileRoute } from "@tanstack/react-router";
import { ConversationView } from "@/components/chat/ConversationView";
import { Card } from "@/components/ui/card";
import { useThreads } from "@/hooks";

export const Route = createFileRoute("/chat/$threadId")({
	component: RouteComponent,
});

function RouteComponent() {
	const { threadId } = Route.useParams();
	const { threads, getThreadMessages, addMessage } = useThreads();

	const thread = threads.find((t) => t.id === threadId);
	const messages = getThreadMessages(threadId);

	const handleSendMessage = (content: string) => {
		addMessage(threadId, "user", content);

		// Simulate assistant response (placeholder for future AI integration)
		setTimeout(() => {
			addMessage(
				threadId,
				"assistant",
				"This is a placeholder response. AI integration coming soon!",
			);
		}, 1000);
	};

	if (!thread) {
		return (
			<div className="container mx-auto p-6 max-w-4xl">
				<Card className="p-8 text-center">
					<h2 className="text-xl font-semibold mb-2">Thread not found</h2>
					<p className="text-muted-foreground">
						The conversation you're looking for doesn't exist.
					</p>
				</Card>
			</div>
		);
	}

	return (
		<ConversationView
			thread={thread}
			messages={messages}
			onSendMessage={handleSendMessage}
		/>
	);
}
