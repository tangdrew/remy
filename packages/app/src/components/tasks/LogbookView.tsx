/**
 * LogbookView - Things 3-style completed tasks view
 *
 * Features:
 * - Bar chart showing tasks completed over time (last 14 days)
 * - Single flat list sorted by completion date with section headers
 * - Allows reopening tasks (moving back to inbox)
 */

import {
  eachDayOfInterval,
  format,
  isToday,
  isYesterday,
  isThisWeek,
  isSameDay,
  isSameMonth,
  startOfDay,
  subDays,
  endOfDay,
  endOfToday,
} from "date-fns";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { useMemo } from "react";
import { Bar, BarChart, XAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Checkbox } from "@/components/ui/checkbox";
import { useTasks } from "@/hooks/use-tasks";
import type { Task } from "@/types/task";

interface LogbookViewProps {
  onTaskClick?: (task: Task) => void;
}

const chartConfig = {
  completed: {
    label: "Completed",
    color: "hsl(var(--chart-1))",
  },
} satisfies ChartConfig;

export function LogbookView({ onTaskClick }: LogbookViewProps) {
  const { tasks, moveToStatus } = useTasks();

  // Get completed tasks sorted by completion date (most recent first)
  const completedTasks = useMemo(() => {
    return tasks
      .filter((task) => task.completed || task.status === "done")
      .sort((a, b) => {
        // Sort by createdAt as proxy for completion date (ideally we'd have completedAt)
        const dateA = new Date(a.createdAt).getTime();
        const dateB = new Date(b.createdAt).getTime();
        return dateB - dateA;
      });
  }, [tasks]);

  // Generate chart data for last 14 days
  const chartData = useMemo(() => {
    const today = endOfToday();
    const days = eachDayOfInterval({
      start: subDays(today, 13),
      end: today,
    });

    return days.map((day) => {
      const count = completedTasks.filter((task) =>
        isSameDay(new Date(task.createdAt), day)
      ).length;

      return {
        date: format(day, "MMM d"),
        day: format(day, "EEE"),
        completed: count,
      };
    });
  }, [completedTasks]);

  // Calculate stats
  const stats = useMemo(() => {
    const today = endOfToday();
    const todayCount = completedTasks.filter((task) =>
      isSameDay(new Date(task.createdAt), today)
    ).length;

    const last7Days = completedTasks.filter((task) => {
      const taskDate = new Date(task.createdAt);
      return taskDate >= subDays(today, 6);
    }).length;

    return { todayCount, last7Days, total: completedTasks.length };
  }, [completedTasks]);

  // Group tasks by date for section headers
  const tasksWithSections = useMemo(() => {
    const result: {
      task: Task;
      isFirstOfSection: boolean;
      sectionLabel: string;
    }[] = [];
    let lastSectionLabel = "";

    for (const task of completedTasks) {
      const date = new Date(task.createdAt);
      let sectionLabel: string;

      if (isToday(date)) {
        sectionLabel = "Today";
      } else if (isYesterday(date)) {
        sectionLabel = "Yesterday";
      } else if (isThisWeek(date, { weekStartsOn: 1 })) {
        sectionLabel = format(date, "EEEE"); // Day name like "Monday"
      } else if (isSameMonth(date, new Date())) {
        sectionLabel = "Earlier this month";
      } else {
        sectionLabel = format(date, "MMMM yyyy"); // "December 2025"
      }

      const isFirstOfSection = sectionLabel !== lastSectionLabel;
      lastSectionLabel = sectionLabel;

      result.push({ task, isFirstOfSection, sectionLabel });
    }

    return result;
  }, [completedTasks]);

  const handleReopen = async (task: Task) => {
    await moveToStatus(task.id, "inbox");
  };

  // Empty state
  if (completedTasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-muted-foreground">
        <CheckCircle2 className="h-16 w-16 mb-4 opacity-20" />
        <h3 className="text-lg font-semibold mb-2">No completed tasks yet</h3>
        <p className="text-sm text-center max-w-md">
          Completed tasks will appear here. Start checking off your tasks to see
          your accomplishments!
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Chart Card */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base font-medium">
              Completion History
            </CardTitle>
            <div className="flex items-center gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Today: </span>
                <span className="font-semibold">{stats.todayCount}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Last 7 days: </span>
                <span className="font-semibold">{stats.last7Days}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Total: </span>
                <span className="font-semibold">{stats.total}</span>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <ChartContainer config={chartConfig} className="h-[120px] w-full">
            <BarChart
              data={chartData}
              margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
            >
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tickMargin={4}
                fontSize={10}
              />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    hideIndicator
                    labelFormatter={(_, payload) => {
                      if (payload?.[0]?.payload?.date) {
                        return payload[0].payload.date;
                      }
                      return "";
                    }}
                  />
                }
              />
              <Bar
                dataKey="completed"
                fill="var(--color-completed)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      {/* Task List with Section Headers */}
      <Card>
        <CardContent className="pt-4">
          <div className="space-y-1">
            {tasksWithSections.map(
              ({ task, isFirstOfSection, sectionLabel }) => (
                <div key={task.id}>
                  {/* Section Header */}
                  {isFirstOfSection && (
                    <div className="pt-3 pb-2 first:pt-0">
                      <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                        {sectionLabel}
                      </h3>
                    </div>
                  )}

                  {/* Task Row */}
                  <div className="group flex items-center gap-3 py-2 px-2 -mx-2 rounded-md hover:bg-muted/50 transition-colors">
                    <Checkbox
                      checked={true}
                      disabled
                      className="data-[state=checked]:bg-green-500 data-[state=checked]:border-green-500"
                    />
                    <button
                      type="button"
                      onClick={() => onTaskClick?.(task)}
                      className="flex-1 text-left min-w-0"
                    >
                      <span className="text-sm text-muted-foreground line-through truncate block">
                        {task.title}
                      </span>
                    </button>
                    <span className="text-xs text-muted-foreground/60 hidden sm:block">
                      {format(new Date(task.createdAt), "MMM d")}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                      onClick={() => handleReopen(task)}
                      title="Reopen task"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
