import { createFileRoute, Outlet, useLocation } from "@tanstack/react-router";
import { TasksSidebar } from "@/components/tasks/TasksSidebar";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/tasks")({
	component: TasksLayout,
	// Disable SSR for this route since Zero requires client-side rendering
	ssr: false,
});

function TasksLayout() {
	const isMobile = !useMediaQuery("(min-width: 768px)");
	const location = useLocation();

	// Check if we are at the root /tasks/ path (allowing for trailing slash)
	const isRoot =
		location.pathname === "/tasks" || location.pathname === "/tasks/";

	if (isMobile) {
		// Mobile: Stack Navigation
		// If at root, show sidebar (list of lists)
		// If at child, show outlet (the list)
		return (
			<div className="flex h-full flex-col bg-background">
				{isRoot ? (
					<div className="flex-1 overflow-auto">
						{/* Mobile Header for Root Tasks View */}
						<div className="flex items-center px-4 h-14 border-b border-border/40 shrink-0">
							<span className="font-semibold">Tasks</span>
						</div>
						<TasksSidebar className="w-full border-r-0 bg-transparent" />
					</div>
				) : (
					<Outlet />
				)}
			</div>
		);
	}

	// Desktop: Side-by-side
	return (
		<div className="flex h-full">
			<TasksSidebar />
			<div className="flex-1 overflow-auto bg-background">
				<Outlet />
			</div>
		</div>
	);
}
