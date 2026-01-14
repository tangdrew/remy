/**
 * /chat route - Thread list view
 *
 * Following ztunes patterns:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads thread data for instant navigation
 */

import {
	createFileRoute,
	useNavigate,
	useSearch,
} from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { type ThreadFilter, ThreadList } from "@/components/chat/ThreadList";
import { Button } from "@/components/ui/button";
import { useThreads } from "@/hooks";
import { queries } from "@/store/zero";

export const Route = createFileRoute("/chat/")({
	component: RouteComponent,
	// Zero doesn't support SSR
	ssr: false,
	// Validate search params
	validateSearch: (search: Record<string, unknown>) => {
		return {
			filter: (search.filter as ThreadFilter) || "all",
		};
	},
	// Preload threads when navigating to this route
	loader: async ({ context }) => {
		// Guard against Zero not being initialized yet (first render before ZeroInit runs)
		context.zero?.run(queries.threads.all());
	},
});

function RouteComponent() {
	const navigate = useNavigate();
	const { filter } = useSearch({ from: "/chat/" });
	const { threads, archiveThread, deleteThread, createThread } = useThreads();

	const handleNewThread = () => {
		const newThread = createThread(
			"", // Title will be auto-generated from first message
			"What can I help you with today?",
		);
		navigate({ to: "/chat/$threadId", params: { threadId: newThread.id } });
	};

	const handleFilterChange = (newFilter: ThreadFilter) => {
		navigate({
			to: "/chat",
			search: { filter: newFilter },
		});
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
				filter={filter}
				onFilterChange={handleFilterChange}
			/>
		</div>
	);
}
