import { ReactNode, useState } from "react";
import { TaskList } from "./TaskList";
import { TaskDetailModal } from "./TaskDetailModal";
import type { TaskState } from "@remy/core/state/schema";
import { cn } from "@/lib/utils";
import { SecondarySidebarTrigger } from "@/components/ui/secondary-sidebar";

interface TaskViewProps {
  title: string;
  icon?: ReactNode;
  tasks: TaskState[];
  emptyMessage?: string;
  headerAction?: ReactNode;
  className?: string;
}

export function TaskView({
  title,
  icon,
  tasks,
  emptyMessage,
  headerAction,
  className,
}: TaskViewProps) {
  const [selectedTask, setSelectedTask] = useState<TaskState | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleTaskClick = (task: TaskState) => {
    setSelectedTask(task);
    setIsModalOpen(true);
  };

  const handleModalClose = (open: boolean) => {
    setIsModalOpen(open);
    if (!open) {
      // Clear selection after animation completes
      setTimeout(() => setSelectedTask(null), 200);
    }
  };

  return (
    <div className={cn("flex flex-col h-full max-w-4xl mx-auto px-4 py-4 md:px-8 md:py-8", className)}>
      <div className="flex items-center gap-3 mb-6">
        <SecondarySidebarTrigger />
        {icon && <div className="text-primary">{icon}</div>}
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {headerAction && <div className="ml-auto">{headerAction}</div>}
      </div>
      
      <div className="flex-1 overflow-auto">
        <TaskList 
          tasks={tasks} 
          emptyMessage={emptyMessage}
          onTaskClick={handleTaskClick}
        />
      </div>

      <TaskDetailModal
        task={selectedTask}
        open={isModalOpen}
        onOpenChange={handleModalClose}
      />
    </div>
  );
}

