import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Calendar } from "lucide-react";
import { useMemo } from "react";
import type { SortOption } from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/upcoming")({
  component: UpcomingRoute,
  // Disable SSR for this route since Zero requires client-side rendering
  ssr: false,
});

// Default sort: by due date (asc), then createdAt (desc)
const defaultSort: SortOption[] = [
  { field: "dueAt", direction: "asc" },
  { field: "createdAt", direction: "desc" },
];

function UpcomingRoute() {
  const allTasks = useTasks();

  const upcomingTasks = useMemo(() => {
    const now = new Date();
    // Reset time to end of today for comparison
    now.setHours(23, 59, 59, 999);
    
    return allTasks.filter((t) => {
      if (t.status === "done" || t.status === "cancelled") return false;
      if (!t.dueAt) return false;
      return new Date(t.dueAt) > now;
    });
  }, [allTasks]);

  return (
    <TaskView
      title="Upcoming"
      icon={<Calendar className="w-6 h-6 text-red-500" />}
      tasks={upcomingTasks}
      emptyMessage="No upcoming tasks."
      defaultSort={defaultSort}
    />
  );
}
