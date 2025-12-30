import { cn } from "@/lib/utils";
import {
  formatDueDate,
  isDueToday,
  isOverdue,
} from "@/lib/task-utils";
import type { TaskState } from "@remy/core/state/schema";
import { Check, Flag } from "lucide-react";
import { useState } from "react";

interface TaskItemProps {
  task: TaskState;
  onClick?: (task: TaskState) => void;
  className?: string;
  onToggle?: (task: TaskState) => void;
}

export function TaskItem({ task, onClick, className, onToggle }: TaskItemProps) {
  const [isHovered, setIsHovered] = useState(false);
  
  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggle?.(task);
  };

  const overdue = isOverdue(task.due_at);
  const dueToday = isDueToday(task.due_at);
  const dueDateFormatted = formatDueDate(task.due_at);
  
  // Parse tags
  const tags = task.tags ? JSON.parse(task.tags) : [];
  
  // Priority colors
  const priorityColor = task.priority >= 3 ? "text-red-500" : 
                       task.priority === 2 ? "text-yellow-500" : "text-muted-foreground";

  return (
    <div 
      className={cn(
        "group flex items-start gap-3 py-2 px-3 -mx-3 rounded-md transition-colors cursor-default select-none",
        "hover:bg-accent/50",
        task.status === "done" && "opacity-50",
        className
      )}
      onClick={() => onClick?.(task)}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Checkbox */}
      <div className="pt-0.5 shrink-0">
        <button
          type="button"
          onClick={handleToggle}
          className={cn(
            "w-5 h-5 rounded-[4px] border border-muted-foreground/40 flex items-center justify-center transition-all",
            "hover:border-primary hover:bg-primary/10",
            task.status === "done" && "bg-primary border-primary text-primary-foreground hover:bg-primary hover:border-primary"
          )}
        >
          {task.status === "done" && <Check className="w-3.5 h-3.5 stroke-[3]" />}
        </button>
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <div className="flex items-center gap-2">
          <span className={cn(
            "text-sm font-medium leading-tight truncate",
            task.status === "done" && "line-through text-muted-foreground"
          )}>
            {task.title}
          </span>
          
          {/* Tags */}
          {tags.length > 0 && (
            <div className="flex items-center gap-1.5 ml-1">
              {tags.map((tag: string) => (
                <span 
                  key={tag} 
                  className="text-[10px] text-muted-foreground/70 px-1.5 py-0.5 bg-secondary/30 rounded-full"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Metadata Row */}
        {(task.description || task.due_at || task.project) && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {task.due_at && (
              <span className={cn(
                "flex items-center gap-1",
                overdue && "text-red-500 font-medium",
                dueToday && !overdue && "text-yellow-500 font-medium"
              )}>
                {dueDateFormatted}
              </span>
            )}
            
            {task.project && (
              <span className="opacity-70">{task.project}</span>
            )}

            {task.description && (
              <span className="truncate opacity-60 max-w-[200px]">
                {task.description}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Right Side Actions/Indicators */}
      <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
        {task.priority > 0 && (
          <Flag className={cn("w-3.5 h-3.5 fill-current", priorityColor)} />
        )}
      </div>
    </div>
  );
}
