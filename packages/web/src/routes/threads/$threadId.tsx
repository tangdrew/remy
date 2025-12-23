import { createFileRoute } from "@tanstack/react-router";
import { ChatView } from "@/components/chat/ChatView";
import { useLiveStoreReady } from "@/store";

export const Route = createFileRoute("/threads/$threadId")({
	component: ThreadView,
});

function ThreadView() {
	const { threadId } = Route.useParams();
	const isReady = useLiveStoreReady();

	if (!isReady) {
		return (
			<div className="h-full flex items-center justify-center">
				<p className="text-muted-foreground">Loading...</p>
			</div>
		);
	}

	return (
		<div className="h-full">
			<ChatView threadId={threadId} />
		</div>
	);
}
