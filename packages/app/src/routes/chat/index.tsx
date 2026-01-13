/**
 * /chat route - Thread list view
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { ThreadList } from "@/components/chat/ThreadList";
import { Button } from "@/components/ui/button";
import { useThreads } from "@/hooks";

export const Route = createFileRoute("/chat/")({
	component: RouteComponent,
});

function RouteComponent() {
	const navigate = useNavigate();
	const { threads, archiveThread, deleteThread, createThread } = useThreads();

	const handleNewThread = () => {
		const newThread = createThread(
			"New Conversation",
			"What can I help you with today?",
		);
		navigate({ to: "/chat/$threadId", params: { threadId: newThread.id } });
	};

	return (
		<div className="container mx-auto p-4 max-w-3xl">
			<div className="flex items-center justify-between mb-4">
				<h1 className="text-lg font-medium tracking-tight">Agent Chat</h1>
				<Button onClick={handleNewThread} size="sm" className="h-8">
					<Plus className="h-3.5 w-3.5 mr-1.5" />
					New Thread
				</Button>
			</div>

			<ThreadList
				threads={threads}
				onArchive={archiveThread}
				onDelete={deleteThread}
			/>
		</div>
	);
}
