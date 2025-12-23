import { Link } from "@tanstack/react-router";
import { MessageSquare, PlusIcon } from "lucide-react";
import { Button } from "~/components/ui/button";
import { useThreads } from "~/hooks/useThreads";

export function Sidebar() {
	const threads = useThreads();

	return (
		<aside className="w-64 border-r bg-muted/50 p-4 flex flex-col">
			<Button className="w-full mb-4">
				<PlusIcon className="w-4 h-4 mr-2" />
				New Thread
			</Button>
			<nav className="flex-1 space-y-1">
				{threads.map((thread) => (
					<Link
						key={thread.id}
						to="/threads/$threadId"
						params={{ threadId: thread.id }}
						className="flex items-center gap-2 px-3 py-2 rounded-md hover:bg-accent"
					>
						<MessageSquare className="w-4 h-4" />
						<span className="truncate">{thread.title || "Untitled"}</span>
					</Link>
				))}
			</nav>
		</aside>
	);
}
