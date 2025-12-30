import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Inbox } from "lucide-react";
import { useMemo } from "react";

export const Route = createFileRoute("/tasks/inbox")({
  component: InboxRoute,
});

function InboxRoute() {
  const allTasks = useTasks();

  const inboxTasks = useMemo(() => {
    return allTasks
      .filter((t) => t.status === "inbox")
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [allTasks]);

  return (
    <TaskView
      title="Inbox"
      icon={<Inbox className="w-6 h-6 text-blue-500" />}
      tasks={inboxTasks}
      emptyMessage="Inbox is empty."
    />
  );
}
