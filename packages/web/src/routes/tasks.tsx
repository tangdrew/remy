import { createFileRoute, Outlet } from "@tanstack/react-router";
import { TasksSidebar } from "@/components/tasks/TasksSidebar";
import {
	SecondarySidebarProvider,
	SecondarySidebar,
	useSecondarySidebar,
} from "@/components/ui/secondary-sidebar";

export const Route = createFileRoute("/tasks")({
	component: TasksLayout,
});

function TasksSidebarContent() {
	const { setIsOpen } = useSecondarySidebar();
	return <TasksSidebar onNavigate={() => setIsOpen(false)} />;
}

function TasksLayout() {
	return (
		<SecondarySidebarProvider>
			<div className="flex h-full">
        <SecondarySidebar className="w-[200px] shrink-0 border-r border-border/40 bg-card/10 h-full py-4 flex flex-col gap-1">
          <TasksSidebarContent />
        </SecondarySidebar>
				<div className="flex-1 overflow-auto bg-background">
					<Outlet />
				</div>
			</div>
		</SecondarySidebarProvider>
	);
}
