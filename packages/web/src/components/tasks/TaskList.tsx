import type { TaskState } from "@remy/core/state/schema";
import { TaskItem } from "./TaskItem";
import { updateTask } from "@/lib/hub-client";
import { TaskStatus } from "@remy/core";

interface TaskListProps {
  tasks: TaskState[];
  onTaskClick?: (task: TaskState) => void;
  emptyMessage?: string;
  groupBy?: "none" | "status" | "quadrant";
  /** Show created date on each task item */
  showCreatedDate?: boolean;
  /** Show completed date on each task item */
  showCompletedDate?: boolean;
}

export function TaskList({
  tasks,
  onTaskClick,
  emptyMessage = "No tasks to display",
  groupBy = "none",
  showCreatedDate = false,
  showCompletedDate = false,
}: TaskListProps) {
  
  const handleToggle = async (task: TaskState) => {
    // Optimistic or waiting? For now, we'll just fire and let the subscription update the UI
    const newStatus: TaskStatus = task.status === "done" ? "todo" : "done";
    
    try {
      await updateTask(task.id, { status: newStatus });
    } catch (err) {
      console.error("Failed to update task status:", err);
      // TODO: Show toast error
    }
  };

  if (tasks.length === 0) {
    return (
      <div className="flex items-center justify-center py-20 opacity-50 select-none">
        <p className="text-muted-foreground text-sm">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-0.5">
      {tasks.map((task) => (
        <TaskItem 
          key={task.id} 
          task={task} 
          onClick={onTaskClick}
          onToggle={handleToggle}
          showCreatedDate={showCreatedDate}
          showCompletedDate={showCompletedDate}
        />
      ))}
    </div>
  );
}
