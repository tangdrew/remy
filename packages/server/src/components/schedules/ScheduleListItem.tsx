import type { Schedule } from '@remy/core'
import { Clock, MoreHorizontal, Play, Pencil, Trash2 } from 'lucide-react'
import { useId } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

interface ScheduleListItemProps {
  schedule: Schedule
  onToggleEnabled: (id: string, enabled: boolean) => void
  onEdit: (schedule: Schedule) => void
  onDelete: (schedule: Schedule) => void
  onRunNow: (schedule: Schedule) => void
  isRunning?: boolean
}

export function ScheduleListItem({
  schedule,
  onToggleEnabled,
  onEdit,
  onDelete,
  onRunNow,
  isRunning = false,
}: ScheduleListItemProps) {
  const enabledId = useId()

  const formatRelativeTime = (date: Date | null | string): string => {
    if (!date) return '-'
    const d = new Date(date)
    const now = new Date()
    const diff = d.getTime() - now.getTime()
    const isPast = diff < 0
    const absDiff = Math.abs(diff)

    const minutes = Math.floor(absDiff / 60000)
    const hours = Math.floor(minutes / 60)
    const days = Math.floor(hours / 24)

    if (days > 0) return isPast ? `${days}d ago` : `in ${days}d`
    if (hours > 0) return isPast ? `${hours}h ago` : `in ${hours}h`
    if (minutes > 0) return isPast ? `${minutes}m ago` : `in ${minutes}m`
    return 'now'
  }

  return (
    <tr className="group border-b last:border-0 hover:bg-muted/30 transition-colors">
      {/* Status */}
      <td className="py-3 px-3 sm:px-4 w-10 align-middle">
        <Switch
          id={enabledId}
          checked={schedule.enabled}
          onCheckedChange={(checked) => onToggleEnabled(schedule.id, checked)}
          className="scale-75 data-[state=checked]:bg-primary"
        />
      </td>

      {/* Main Info */}
      <td className="py-3 px-3 sm:px-4 align-middle min-w-0 max-w-[200px] sm:max-w-md">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={cn(
                'font-medium truncate text-sm sm:text-base',
                !schedule.enabled && 'text-muted-foreground'
              )}
            >
              {schedule.name}
            </span>
            <Badge
              variant={schedule.enabled ? 'outline' : 'secondary'}
              className="text-[10px] h-5 px-1.5 font-normal shrink-0"
            >
              {schedule.enabled ? 'Active' : 'Paused'}
            </Badge>
            <Badge variant="default" className="text-[10px] h-5 px-1.5 font-normal shrink-0">
              {schedule.execution === 'function' ? 'Function' : 'Agent'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground truncate font-mono opacity-80">
            {schedule.execution === 'function' ? schedule.function : schedule.prompt}
          </p>
        </div>
      </td>

      {/* Schedule Detail (Cron/Time) - Hidden on mobile */}
      <td className="hidden sm:table-cell py-3 px-3 sm:px-4 align-middle whitespace-nowrap">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Clock className="w-3 h-3 shrink-0" />
          <span className="font-mono text-xs">
            {schedule.type === 'recurring'
              ? schedule.cron
              : new Date(schedule.runAt).toLocaleDateString()}
          </span>
        </div>
      </td>

      {/* Last Run - Hidden on tablet/mobile */}
      <td className="hidden md:table-cell py-3 px-3 sm:px-4 align-middle whitespace-nowrap text-xs text-muted-foreground">
        <span className={cn(!schedule.lastRunAt && 'opacity-50')}>
          {schedule.lastRunAt ? formatRelativeTime(schedule.lastRunAt) : '-'}
        </span>
      </td>

      {/* Next Run - Hidden on tablet/mobile */}
      <td className="hidden lg:table-cell py-3 px-3 sm:px-4 align-middle whitespace-nowrap text-xs text-muted-foreground">
        <span className={cn(!schedule.nextRunAt && 'opacity-50')}>
          {schedule.nextRunAt ? formatRelativeTime(schedule.nextRunAt) : '-'}
        </span>
      </td>

      {/* Actions */}
      <td className="py-3 px-3 sm:px-4 w-10 align-middle text-right">
        <div className="flex items-center justify-end gap-1">
          {/* Desktop Actions (Hover only) */}
          <div className="hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={(e) => {
                      e.stopPropagation()
                      onRunNow(schedule)
                    }}
                    disabled={isRunning}
                  >
                    <Play
                      className={cn(
                        'h-4 w-4 text-muted-foreground hover:text-foreground',
                        isRunning && 'animate-pulse text-primary'
                      )}
                    />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Run now</TooltipContent>
              </Tooltip>
            </TooltipProvider>

            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={(e) => {
                      e.stopPropagation()
                      onEdit(schedule)
                    }}
                  >
                    <Pencil className="h-4 w-4 text-muted-foreground hover:text-foreground" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Edit</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>

          {/* Mobile/Always accessible Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  'h-8 w-8',
                  // On desktop, hide unless hovered to match other actions
                  'sm:opacity-0 sm:group-hover:opacity-100 transition-opacity'
                )}
              >
                <MoreHorizontal className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuLabel>Actions</DropdownMenuLabel>
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation()
                  onRunNow(schedule)
                }}
                disabled={isRunning}
              >
                <Play className={cn('mr-2 h-4 w-4', isRunning && 'animate-pulse')} />
                Run Now
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation()
                  onEdit(schedule)
                }}
              >
                <Pencil className="mr-2 h-4 w-4" /> Edit
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={(e) => {
                  e.stopPropagation()
                  onDelete(schedule)
                }}
                className="text-destructive focus:text-destructive"
              >
                <Trash2 className="mr-2 h-4 w-4" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </td>
    </tr>
  )
}
