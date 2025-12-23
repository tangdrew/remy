import { Link } from "@tanstack/react-router";
import { MessageSquare, PlusIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { useThreads } from "@/hooks/useThreads";
import { clientConfig } from "@/lib/config";
import { useLiveStoreReady } from "@/store";

export function Sidebar() {
	const isReady = useLiveStoreReady();
	const [isCreating, setIsCreating] = useState(false);

	const handleNewThread = useCallback(async () => {
		if (isCreating) return;

		setIsCreating(true);
		try {
			// Send empty message.send command to create a new thread
			const res = await fetch(
				`${clientConfig.hubUrl}/clients/${clientConfig.clientId}/commands`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						type: "message.send",
						content: "", // Empty content just creates thread
					}),
				}
			);

			if (!res.ok) {
				throw new Error(`Failed to create thread: ${res.status}`);
			}

			// The hub will emit a thread.created event via SSE
			// which useHubEvents will pick up and add to LiveStore.
			// We could optionally navigate to the new thread by listening
			// for the event, but for now we'll let the user click on it.
		} catch (error) {
			console.error("Failed to create thread:", error);
		} finally {
			setIsCreating(false);
		}
	}, [isCreating]);

	return (
		<aside className="w-64 border-r bg-muted/50 p-4 flex flex-col">
			<Button
				className="w-full mb-4"
				onClick={handleNewThread}
				disabled={isCreating}
			>
				<PlusIcon className="w-4 h-4 mr-2" />
				{isCreating ? "Creating..." : "New Thread"}
			</Button>
			<nav className="flex-1 space-y-1 overflow-y-auto">
				{isReady && <ThreadList />}
			</nav>
		</aside>
	);
}

function ThreadList() {
	const threads = useThreads();

	if (threads.length === 0) {
		return (
			<p className="text-sm text-muted-foreground px-3 py-2">
				No threads yet. Create one to get started.
			</p>
		);
	}

	return (
		<>
			{threads.map((thread) => (
				<Link
					key={thread.id}
					to="/threads/$threadId"
					params={{ threadId: thread.id }}
					className="flex items-center gap-2 px-3 py-2 rounded-md hover:bg-accent [&.active]:bg-accent"
				>
					<MessageSquare className="w-4 h-4 flex-shrink-0" />
					<span className="truncate">{thread.title || "Untitled"}</span>
				</Link>
			))}
		</>
	);
}
