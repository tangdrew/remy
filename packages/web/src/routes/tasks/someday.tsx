import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Archive } from "lucide-react";
import { useMemo } from "react";
import type { SortOption } from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/someday")({
  component: SomedayRoute,
});

// Default sort: by due date (asc), then created_at (desc)
const defaultSort: SortOption[] = [
  { field: "due_at", direction: "asc" },
  { field: "created_at", direction: "desc" },
];

function SomedayRoute() {
  const allTasks = useTasks();

  const somedayTasks = useMemo(() => {
    // Someday = cancelled status (proxy for backlogged/inactive tasks)
    return allTasks.filter((t) => t.status === "cancelled");
  }, [allTasks]);

  return (
    <TaskView
      title="Someday"
      icon={<Archive className="w-6 h-6 text-amber-500" />}
      tasks={somedayTasks}
      emptyMessage="No tasks in Someday."
      defaultSort={defaultSort}
      showInlineAdd={false}
    />
  );
}

