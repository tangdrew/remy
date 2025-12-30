import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Calendar } from "lucide-react";
import { useMemo } from "react";

export const Route = createFileRoute("/tasks/upcoming")({
  component: UpcomingRoute,
});

function UpcomingRoute() {
  const allTasks = useTasks();

  const upcomingTasks = useMemo(() => {
    const now = new Date();
    // Reset time to end of today for comparison
    now.setHours(23, 59, 59, 999);
    
    return allTasks
      .filter((t) => {
         if (t.status === "done" || t.status === "cancelled") return false;
         if (!t.due_at) return false;
         return new Date(t.due_at) > now;
      })
      .sort((a, b) => new Date(a.due_at!).getTime() - new Date(b.due_at!).getTime());
  }, [allTasks]);

  return (
    <TaskView
      title="Upcoming"
      icon={<Calendar className="w-6 h-6 text-red-500" />}
      tasks={upcomingTasks}
      emptyMessage="No upcoming tasks."
    />
  );
}
