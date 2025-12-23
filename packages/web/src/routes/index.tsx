import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
	component: Dashboard,
});

function Dashboard() {
	return (
		<div className="p-8">
			<h2 className="text-2xl font-bold mb-4">Welcome to Remy</h2>
			<p className="text-muted-foreground">
				Select a thread or create a new one to get started.
			</p>
		</div>
	);
}
