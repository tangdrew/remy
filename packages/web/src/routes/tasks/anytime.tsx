import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Layers } from "lucide-react";
import { useMemo } from "react";
import type { SortOption } from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/anytime")({
  component: AnytimeRoute,
});

// Default sort: by due date (asc), then created_at (desc)
// For anytime tasks (no due date), this effectively sorts by created_at
const defaultSort: SortOption[] = [
  { field: "due_at", direction: "asc" },
  { field: "created_at", direction: "desc" },
];

function AnytimeRoute() {
  const allTasks = useTasks();

  const anytimeTasks = useMemo(() => {
    return allTasks.filter((t) => {
      // Anytime = Todo status but no specific due date
      return t.status === "todo" && !t.due_at;
    });
  }, [allTasks]);

  return (
    <TaskView
      title="Anytime"
      icon={<Layers className="w-6 h-6 text-emerald-500" />}
      tasks={anytimeTasks}
      emptyMessage="No tasks for anytime."
      defaultSort={defaultSort}
    />
  );
}

