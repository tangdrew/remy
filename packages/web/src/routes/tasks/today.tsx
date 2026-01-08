import { createFileRoute } from "@tanstack/react-router";
import { TaskView } from "@/components/tasks/TaskView";
import { useTasks } from "@/store";
import { Star } from "lucide-react";
import { useMemo } from "react";
import { 
  isDueToday, 
  isOverdue, 
  isScheduledForFuture,
  calculateFocusScore,
  type SortOption 
} from "@/lib/task-utils";

export const Route = createFileRoute("/tasks/today")({
  component: TodayRoute,
  // Disable SSR for this route since Zero requires client-side rendering
  ssr: false,
});

// Default sort: by priority (high first), then due date (soonest first)
const defaultSort: SortOption[] = [
  { field: "priority", direction: "desc" },
  { field: "dueAt", direction: "asc" },
];

function TodayRoute() {
  const allTasks = useTasks();

  // Today view shows tasks that need attention NOW:
  // - Overdue tasks (urgent - should have been done)
  // - Tasks due today (time-sensitive)
  // - Tasks marked as "in_progress" (actively being worked on)
  // 
  // Excludes:
  // - Completed/cancelled tasks
  // - Inbox items (not yet processed)
  // - Tasks scheduled for the future (deferred)
  // - "todo" tasks without a due date (those go in Anytime)
  const todayTasks = useMemo(() => {
    return allTasks
      .filter((t) => {
        // Skip completed/cancelled
        if (t.status === "done" || t.status === "cancelled") return false;
        
        // Skip inbox items - they need to be processed first
        if (t.status === "inbox") return false;
        
        // Skip tasks scheduled for the future
        if (isScheduledForFuture(t.scheduledAt)) return false;
        
        // Include: overdue, due today, or in progress
        const isDueOrOverdue = t.dueAt && (isDueToday(t.dueAt) || isOverdue(t.dueAt));
        const isActive = t.status === "in_progress";
        
        return isDueOrOverdue || isActive;
      })
      .sort((a, b) => {
        // Sort by focus score (highest first)
        const scoreA = calculateFocusScore(a);
        const scoreB = calculateFocusScore(b);
        return scoreB - scoreA;
      });
  }, [allTasks]);

  return (
    <TaskView
      title="Today"
      icon={<Star className="w-6 h-6 fill-yellow-500 text-yellow-500" />}
      tasks={todayTasks}
      emptyMessage="No urgent tasks for today. Check your inbox or enjoy the moment!"
      defaultSort={defaultSort}
      defaultNewTaskStatus="todo"
    />
  );
}
