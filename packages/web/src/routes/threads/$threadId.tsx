import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/threads/$threadId")({
	component: ThreadView,
});

function ThreadView() {
	const { threadId } = Route.useParams();

	return (
		<div className="h-full p-4">
			<p>Thread: {threadId}</p>
			{/* ChatView will be implemented in next task */}
		</div>
	);
}
