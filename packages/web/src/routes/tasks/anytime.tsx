import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Layers } from "lucide-react";
import { useMemo } from "react";

export const Route = createFileRoute("/tasks/anytime")({
  component: AnytimeRoute,
});

function AnytimeRoute() {
  const allTasks = useTasks();

  const anytimeTasks = useMemo(() => {
    return allTasks
      .filter((t) => {
         // Anytime = Todo status but no specific due date?
         // Or explicitly marked?
         // For now: status=todo AND no due date.
         return t.status === "todo" && !t.due_at;
      })
      .sort((a, b) => b.priority - a.priority);
  }, [allTasks]);

  return (
    <TaskView
      title="Anytime"
      icon={<Layers className="w-6 h-6 text-emerald-500" />}
      tasks={anytimeTasks}
      emptyMessage="No tasks for anytime."
    />
  );
}

