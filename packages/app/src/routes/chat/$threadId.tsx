/**
 * /chat/$threadId route - Conversation view
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads thread and messages for instant navigation
 * - loaderDeps extracts threadId from params for loader use
 */

import { createFileRoute } from "@tanstack/react-router";
import { ConversationView } from "@/components/chat/ConversationView";
import { Card } from "@/components/ui/card";
import { useThreads } from "@/hooks";
import { queries, useQuery } from "@/store/zero";
import type { Message } from "@/types/thread";

export const Route = createFileRoute("/chat/$threadId")({
	component: RouteComponent,
	// Zero doesn't support SSR
	ssr: false,
	// Preload thread and its messages when navigating
	// Path params ($threadId) are available directly in params
	loader: async ({ context, params }) => {
		const { threadId } = params;
		// Preload both the thread and its messages in parallel
		// Guard against Zero not being initialized yet (first render before ZeroInit runs)
		context.zero?.run(queries.threads.byId({ id: threadId }));
		context.zero?.run(queries.messages.byThread({ threadId }));
	},
});

function RouteComponent() {
	const { threadId } = Route.useParams();
	const { threads, addMessage } = useThreads();

	// Use Zero query directly for reactive message access
	const [messageRows] = useQuery(queries.messages.byThread({ threadId }));

	const thread = threads.find((t) => t.id === threadId);

	// Convert Zero message rows to app Message type
	const messages: Message[] = messageRows.map((row: any) => ({
		id: row.id,
		threadId: row.thread_id,
		role: row.role as Message["role"],
		content: row.content,
		timestamp: row.created_at ? new Date(row.created_at) : new Date(),
	}));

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
