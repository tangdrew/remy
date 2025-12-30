import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Star } from "lucide-react";
import { useMemo } from "react";
import { isDueToday, isOverdue } from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/today")({
  component: TodayRoute,
});

function TodayRoute() {
  const allTasks = useTasks();

  const todayTasks = useMemo(() => {
    return allTasks.filter((t) => {
      if (t.status === "done" || t.status === "cancelled") return false;
      // Include explicitly marked "todo" (if that means Today in this system) 
      // OR due today OR overdue
      // In Things, "Today" is a specific list. Here we might map it to "todo" status 
      // or due date. Let's assume due_at <= Today OR status='todo' if we treat 'todo' as Today list.
      // But typically 'todo' is Next Actions. 
      // Let's rely on Due Date + explicitly marked.
      
      const isDueOrOverdue = t.due_at && (isDueToday(t.due_at) || isOverdue(t.due_at));
      // For now, let's include 'todo' status as well if no date, or just date?
      // User said "Clone Things". Things allows any task to be in Today.
      // Let's assume 'todo' status = Today for now, and 'inbox' = Inbox.
      
      return isDueOrOverdue || t.status === "todo";
    }).sort((a, b) => {
        // Sort: Overdue first, then priority, then creation
        const aOverdue = a.due_at ? isOverdue(a.due_at) : false;
        const bOverdue = b.due_at ? isOverdue(b.due_at) : false;
        
        if (aOverdue && !bOverdue) return -1;
        if (!aOverdue && bOverdue) return 1;
        
        return b.priority - a.priority;
    });
  }, [allTasks]);

  return (
    <TaskView
      title="Today"
      icon={<Star className="w-6 h-6 fill-yellow-500 text-yellow-500" />}
      tasks={todayTasks}
      emptyMessage="No tasks for today. Enjoy your day!"
    />
  );
}
