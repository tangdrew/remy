import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppLayout } from "@/components/AppLayout";
import { TasksSidebar } from "@/components/tasks/TasksSidebar";

export const Route = createFileRoute("/tasks")({
  component: TasksLayout,
});

function TasksLayout() {
  return (
    <AppLayout>
      <div className="flex h-full">
        <TasksSidebar />
        <div className="flex-1 overflow-auto bg-background">
          <Outlet />
        </div>
      </div>
    </AppLayout>
  );
}
