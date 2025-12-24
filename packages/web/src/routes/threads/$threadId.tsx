import { createFileRoute } from "@tanstack/react-router";
import { ChatView } from "@/components/chat/ChatView";

export const Route = createFileRoute("/threads/$threadId")({
	component: ThreadView,
});

function ThreadView() {
	const { threadId } = Route.useParams();

	return (
		<div className="h-full">
			<ChatView threadId={threadId} />
		</div>
	);
}
