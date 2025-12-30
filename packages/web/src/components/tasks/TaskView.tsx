import { ReactNode } from "react";
import { TaskList } from "./TaskList";
import { TaskState } from "@remy/core/state/schema";
import { cn } from "@/lib/utils";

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
  return (
    <div className={cn("flex flex-col h-full max-w-4xl mx-auto px-8 py-8", className)}>
      <div className="flex items-center gap-3 mb-6">
        {icon && <div className="text-primary">{icon}</div>}
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {headerAction && <div className="ml-auto">{headerAction}</div>}
      </div>
      
      <div className="flex-1 overflow-auto">
        <TaskList 
          tasks={tasks} 
          emptyMessage={emptyMessage}
        />
      </div>
    </div>
  );
}

