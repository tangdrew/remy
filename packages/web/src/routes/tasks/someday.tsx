import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Archive } from "lucide-react";
import { useMemo } from "react";
import type { SortOption } from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/someday")({
  component: SomedayRoute,
  // Disable SSR for this route since Zero requires client-side rendering
  ssr: false,
});

// Default sort: by due date (asc), then createdAt (desc)
const defaultSort: SortOption[] = [
  { field: "dueAt", direction: "asc" },
  { field: "createdAt", direction: "desc" },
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

