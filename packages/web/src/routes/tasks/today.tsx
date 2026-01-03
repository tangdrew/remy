import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Star } from "lucide-react";
import { useMemo } from "react";
import { isDueToday, isOverdue, type SortOption } from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/today")({
  component: TodayRoute,
});

// Default sort: by due date (asc), then created_at (desc)
const defaultSort: SortOption[] = [
  { field: "due_at", direction: "asc" },
  { field: "created_at", direction: "desc" },
];

function TodayRoute() {
  const allTasks = useTasks();

  const todayTasks = useMemo(() => {
    return allTasks.filter((t) => {
      if (t.status === "done" || t.status === "cancelled") return false;
      // Include tasks due today, overdue, or with "todo" status
      const isDueOrOverdue = t.due_at && (isDueToday(t.due_at) || isOverdue(t.due_at));
      return isDueOrOverdue || t.status === "todo";
    });
  }, [allTasks]);

  return (
    <TaskView
      title="Today"
      icon={<Star className="w-6 h-6 fill-yellow-500 text-yellow-500" />}
      tasks={todayTasks}
      emptyMessage="No tasks for today. Enjoy your day!"
      defaultSort={defaultSort}
      defaultNewTaskStatus="todo"
    />
  );
}
