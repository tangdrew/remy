import { cn } from "@/lib/utils";
import {
  formatDueDate,
  formatRelativeDate,
  isDueToday,
  isOverdue,
} from "@/lib/task-utils";
import type { TaskState } from "@remy/core/state/schema";
import { Check, Flag } from "lucide-react";

interface TaskItemProps {
  task: TaskState;
  onClick?: (task: TaskState) => void;
  className?: string;
  onToggle?: (task: TaskState) => void;
  /** Show created date (subtle, for inbox views) */
  showCreatedDate?: boolean;
  /** Show completed date (for logbook view) */
  showCompletedDate?: boolean;
}

export function TaskItem({ 
  task, 
  onClick, 
  className, 
  onToggle,
  showCreatedDate = false,
  showCompletedDate = false,
}: TaskItemProps) {
  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    onToggle?.(task);
  };

  const overdue = isOverdue(task.dueAt);
  const dueToday = isDueToday(task.dueAt);
  const dueDateFormatted = formatDueDate(task.dueAt);
  const createdDateFormatted = formatRelativeDate(task.createdAt);
  const completedDateFormatted = formatRelativeDate(task.completedAt);
  
  // Parse tags - handle both string (JSON) and array formats
  const tags = Array.isArray(task.tags) ? task.tags : (task.tags ? JSON.parse(task.tags) : []);
  
  // Determine which secondary date to show
  const secondaryDate = showCompletedDate && task.completedAt 
    ? completedDateFormatted
    : showCreatedDate 
    ? createdDateFormatted 
    : null;
  
  // Priority colors
  const priorityColor = task.priority >= 3 ? "text-red-500" : 
                       task.priority === 2 ? "text-yellow-500" : "text-muted-foreground";

  // Use a button when clickable for accessibility, otherwise just a div
  const Wrapper = onClick ? "button" : "div";

  return (
    <Wrapper 
      type={onClick ? "button" : undefined}
      className={cn(
        "group flex items-start gap-3 py-2 px-3 -mx-3 rounded-md transition-colors select-none text-left w-full",
        onClick && "cursor-pointer hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        !onClick && "cursor-default",
        task.status === "done" && "opacity-50",
        className
      )}
      onClick={onClick ? () => onClick(task) : undefined}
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
        {(task.description || task.dueAt || task.project) && (
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {task.dueAt && (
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

      {/* Right Side - Date and Priority */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Secondary date (created or completed) - always visible but subtle */}
        {secondaryDate && (
          <span className="text-[11px] text-muted-foreground/50 tabular-nums">
            {secondaryDate}
          </span>
        )}
        
        {/* Priority flag - shown on hover */}
        <div className="opacity-0 group-hover:opacity-100 transition-opacity">
          {task.priority > 0 && (
            <Flag className={cn("w-3.5 h-3.5 fill-current", priorityColor)} />
          )}
        </div>
      </div>
    </Wrapper>
  );
}
