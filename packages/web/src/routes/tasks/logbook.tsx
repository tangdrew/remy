import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { BookCheck } from "lucide-react";
import { useMemo } from "react";

export const Route = createFileRoute("/tasks/logbook")({
  component: LogbookRoute,
});

function LogbookRoute() {
  const allTasks = useTasks();

  const logbookTasks = useMemo(() => {
    return allTasks
      .filter((t) => t.status === "done")
      .sort((a, b) => {
          // Sort by completed_at if available, else updated_at
          const timeA = a.completed_at ? new Date(a.completed_at).getTime() : new Date(a.updated_at).getTime();
          const timeB = b.completed_at ? new Date(b.completed_at).getTime() : new Date(b.updated_at).getTime();
          return timeB - timeA;
      });
  }, [allTasks]);

  return (
    <TaskView
      title="Logbook"
      icon={<BookCheck className="w-6 h-6 text-slate-500" />}
      tasks={logbookTasks}
      emptyMessage="No completed tasks yet."
    />
  );
}
