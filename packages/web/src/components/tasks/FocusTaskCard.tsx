/**
 * FocusTaskCard - Prominent display for the single most important task
 * 
 * Used on the dashboard to draw attention to what the user should work on right now.
 */

import { cn } from "@/lib/utils";
import {
  formatDueDate,
  isOverdue,
  isDueToday,
  calculateFocusScore,
} from "@/lib/task-utils";
import type { TaskState } from "@remy/core/state/schema";
import { Check, Flag, Pencil, Zap } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { updateTask } from "@/lib/hub-client";
import { TaskStatus } from "@remy/core";

interface FocusTaskCardProps {
  task: TaskState;
  className?: string;
  onEdit?: (task: TaskState) => void;
}

export function FocusTaskCard({ task, className, onEdit }: FocusTaskCardProps) {
  const overdue = isOverdue(task.dueAt);
  const dueToday = isDueToday(task.dueAt);
  const dueDateFormatted = task.dueAt ? formatDueDate(task.dueAt) : null;
  const focusScore = calculateFocusScore(task);
  
  // Parse tags - handle both string (JSON) and array formats
  const tags = Array.isArray(task.tags) ? task.tags : (task.tags ? JSON.parse(task.tags) : []);
  
  // Priority display
  const priorityLabel = task.priority === 3 ? "High" : 
                        task.priority === 2 ? "Medium" : 
                        task.priority === 1 ? "Low" : null;
  const priorityColor = task.priority >= 3 ? "text-red-500 bg-red-500/10" : 
                        task.priority === 2 ? "text-yellow-500 bg-yellow-500/10" : 
                        "text-muted-foreground bg-muted";

  const handleComplete = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await updateTask(task.id, { status: "done" as TaskStatus });
    } catch (err) {
      console.error("Failed to complete task:", err);
    }
  };

  const handleClick = () => {
    onEdit?.(task);
  };

  const handleEditClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    onEdit?.(task);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        "relative rounded-xl border-2 border-primary/20 bg-gradient-to-br from-primary/5 to-transparent p-6 transition-all hover:border-primary/40 hover:shadow-lg cursor-pointer text-left w-full",
        overdue && "border-red-500/30 from-red-500/5",
        className
      )}
    >
      {/* Focus indicator */}
      <div className="absolute -top-3 left-4 flex items-center gap-1.5 px-2.5 py-0.5 bg-background rounded-full border border-primary/30">
        <Zap className="w-3.5 h-3.5 text-primary fill-primary" />
        <span className="text-xs font-medium text-primary">Focus Now</span>
      </div>

      <div className="flex items-start gap-4 mt-2">
        {/* Complete button */}
        <button
          type="button"
          onClick={handleComplete}
          className={cn(
            "mt-1 w-7 h-7 rounded-lg border-2 border-muted-foreground/30 flex items-center justify-center transition-all shrink-0",
            "hover:border-primary hover:bg-primary/10 hover:scale-110"
          )}
        >
          <Check className="w-4 h-4 opacity-0 hover:opacity-50 transition-opacity" />
        </button>

        <div className="flex-1 min-w-0">
          {/* Title */}
          <h3 className="text-xl font-semibold tracking-tight leading-tight mb-2">
            {task.title}
          </h3>

          {/* Description preview */}
          {task.description && (
            <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
              {task.description}
            </p>
          )}

          {/* Metadata row */}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {/* Due date */}
            {dueDateFormatted && (
              <span
                className={cn(
                  "flex items-center gap-1.5 px-2 py-0.5 rounded-md",
                  overdue && "text-red-500 bg-red-500/10 font-medium",
                  dueToday && !overdue && "text-yellow-500 bg-yellow-500/10 font-medium",
                  !overdue && !dueToday && "text-muted-foreground bg-muted/50"
                )}
              >
                {dueDateFormatted}
              </span>
            )}

            {/* Priority */}
            {priorityLabel && (
              <span className={cn("flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium", priorityColor)}>
                <Flag className="w-3 h-3 fill-current" />
                {priorityLabel}
              </span>
            )}

            {/* Project */}
            {task.project && (
              <span className="text-muted-foreground/70 text-xs">
                {task.project}
              </span>
            )}

            {/* Tags */}
            {tags.length > 0 && (
              <div className="flex items-center gap-1.5">
                {tags.slice(0, 2).map((tag: string) => (
                  <span
                    key={tag}
                    className="text-[10px] text-muted-foreground/70 px-1.5 py-0.5 bg-secondary/30 rounded-full"
                  >
                    {tag}
                  </span>
                ))}
                {tags.length > 2 && (
                  <span className="text-[10px] text-muted-foreground/50">
                    +{tags.length - 2}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Edit button */}
        <button
          type="button"
          onClick={handleEditClick}
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-primary transition-colors shrink-0 mt-1 p-2 -m-2 rounded-md hover:bg-accent/50"
        >
          <Pencil className="w-4 h-4" />
          <span className="hidden sm:inline">Edit</span>
        </button>
      </div>

      {/* Focus score indicator (subtle) */}
      <div className="absolute bottom-2 right-3 text-[10px] text-muted-foreground/30 tabular-nums">
        score: {focusScore}
      </div>
    </button>
  );
}

/**
 * Empty state when there's no task to focus on
 */
export function FocusEmptyState({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "rounded-xl border-2 border-dashed border-muted-foreground/20 p-8 text-center",
        className
      )}
    >
      <div className="flex flex-col items-center gap-3">
        <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
          <Check className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h3 className="font-medium text-foreground">All clear!</h3>
          <p className="text-sm text-muted-foreground mt-1">
            No urgent tasks right now. Check your{" "}
            <Link to="/tasks/inbox" className="text-primary hover:underline">
              inbox
            </Link>{" "}
            or enjoy the moment.
          </p>
        </div>
      </div>
    </div>
  );
}
