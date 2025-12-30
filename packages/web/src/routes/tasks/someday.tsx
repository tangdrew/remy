import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Archive } from "lucide-react";
import { useMemo } from "react";

export const Route = createFileRoute("/tasks/someday")({
  component: SomedayRoute,
});

function SomedayRoute() {
  const allTasks = useTasks();

  const somedayTasks = useMemo(() => {
    // We don't have a 'someday' status in schema usually. 
    // Using 'cancelled' or maybe we should add 'backlog'?
    // The schema usually has: todo, in_progress, done, blocked, cancelled, inbox.
    // Let's use 'cancelled' for now or maybe 'backlog' if it exists.
    // Checking schema: Filter for cancelled as "Someday/Trash" or maybe specific tag.
    // Let's assume 'cancelled' for now as a proxy, or tasks with no status?
    // Actually, "Someday" in Things is for inactive tasks.
    // Let's use tasks tagged "someday" OR status "cancelled" (if that's how they are used).
    // Better: Just use "cancelled" for now as per Sidebar count logic.
    return allTasks
      .filter((t) => t.status === "cancelled")
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [allTasks]);

  return (
    <TaskView
      title="Someday"
      icon={<Archive className="w-6 h-6 text-amber-500" />}
      tasks={somedayTasks}
      emptyMessage="No tasks in Someday."
    />
  );
}

