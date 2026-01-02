import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Inbox } from "lucide-react";
import { useMemo } from "react";
import type { SortOption } from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/inbox")({
  component: InboxRoute,
});

// Default sort: by due date (asc), then created_at (desc)
const defaultSort: SortOption[] = [
  { field: "due_at", direction: "asc" },
  { field: "created_at", direction: "desc" },
];

function InboxRoute() {
  const allTasks = useTasks();

  const inboxTasks = useMemo(() => {
    return allTasks.filter((t) => t.status === "inbox");
  }, [allTasks]);

  return (
    <TaskView
      title="Inbox"
      icon={<Inbox className="w-6 h-6 text-blue-500" />}
      tasks={inboxTasks}
      emptyMessage="Inbox is empty."
      defaultSort={defaultSort}
      showCreatedDate
    />
  );
}
