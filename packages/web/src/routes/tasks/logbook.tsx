import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { BookCheck } from "lucide-react";
import { useMemo } from "react";
import type { SortOption } from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/logbook")({
  component: LogbookRoute,
  // Disable SSR for this route since Zero requires client-side rendering
  ssr: false,
});

// Default sort: by completedAt descending (most recently completed first)
const defaultSort: SortOption[] = [
  { field: "completedAt", direction: "desc" },
];

function LogbookRoute() {
  const allTasks = useTasks();

  const logbookTasks = useMemo(() => {
    return allTasks.filter((t) => t.status === "done");
  }, [allTasks]);

  return (
    <TaskView
      title="Logbook"
      icon={<BookCheck className="w-6 h-6 text-slate-500" />}
      tasks={logbookTasks}
      emptyMessage="No completed tasks yet."
      defaultSort={defaultSort}
      showCompletedDate
      showInlineAdd={false}
    />
  );
}
