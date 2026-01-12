/**
 * QuickCapture - Things 3 style inline task creation
 *
 * Features:
 * - Cmd+K keyboard shortcut to open
 * - Minimal title input that expands to show more fields
 * - Description/notes field
 * - Quick date shortcuts: Today, Tomorrow, This Weekend, Next Week
 * - Scheduled date (when to start)
 * - Due date (deadline)
 * - Project selection
 * - Tags with # autocomplete
 * - Priority selection
 * - Smooth expand/collapse animations
 * - Creates task with status based on scheduling
 */

import { useState, useEffect, useRef, useId, useCallback } from 'react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { Task } from '@remy/core/types/task'
import {
  Calendar,
  CalendarDays,
  Sun,
  Sunrise,
  Moon,
  FolderOpen,
  Tag,
  Flag,
  ChevronDown,
  X,
  Plus,
} from 'lucide-react'

// ============================================================================
// Date Shortcut Types
// ============================================================================

type DateShortcut = {
  id: string
  label: string
  icon: React.ReactNode
  getDate: () => Date
  color?: string
}

const DATE_SHORTCUTS: DateShortcut[] = [
  {
    id: 'today',
    label: 'Today',
    icon: <Sun className="w-4 h-4" />,
    getDate: () => new Date(),
    color: 'text-yellow-500',
  },
  {
    id: 'tomorrow',
    label: 'Tomorrow',
    icon: <Sunrise className="w-4 h-4" />,
    getDate: () => {
      const d = new Date()
      d.setDate(d.getDate() + 1)
      return d
    },
    color: 'text-orange-500',
  },
  {
    id: 'weekend',
    label: 'This Weekend',
    icon: <Moon className="w-4 h-4" />,
    getDate: () => {
      const d = new Date()
      const day = d.getDay()
      const daysUntilSaturday = day === 0 ? 6 : 6 - day
      d.setDate(d.getDate() + daysUntilSaturday)
      return d
    },
    color: 'text-purple-500',
  },
  {
    id: 'nextweek',
    label: 'Next Week',
    icon: <CalendarDays className="w-4 h-4" />,
    getDate: () => {
      const d = new Date()
      const day = d.getDay()
      const daysUntilMonday = day === 0 ? 1 : 8 - day
      d.setDate(d.getDate() + daysUntilMonday)
      return d
    },
    color: 'text-blue-500',
  },
]

const PRIORITY_OPTIONS = [
  { value: 0, label: 'None', color: 'text-muted-foreground' },
  { value: 1, label: 'Low', color: 'text-blue-500', bgColor: 'bg-blue-500/10' },
  { value: 2, label: 'Medium', color: 'text-yellow-500', bgColor: 'bg-yellow-500/10' },
  { value: 3, label: 'High', color: 'text-red-500', bgColor: 'bg-red-500/10' },
] as const

// ============================================================================
// Helper Functions
// ============================================================================

function formatDateForInput(date: Date): string {
  return date.toISOString().split('T')[0]
}

function formatDateDisplay(dateStr: string): string {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  const today = new Date()
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  // Reset times for comparison
  const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const todayDay = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const tomorrowDay = new Date(tomorrow.getFullYear(), tomorrow.getMonth(), tomorrow.getDate())

  if (dateDay.getTime() === todayDay.getTime()) return 'Today'
  if (dateDay.getTime() === tomorrowDay.getTime()) return 'Tomorrow'

  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

// ============================================================================
// Sub-Components
// ============================================================================

interface DatePickerButtonProps {
  label: string
  icon: React.ReactNode
  value: string
  onChange: (date: string) => void
  placeholder?: string
}

function DatePickerButton({
  label,
  icon,
  value,
  onChange,
  placeholder = 'None',
}: DatePickerButtonProps) {
  const [open, setOpen] = useState(false)
  const inputId = useId()

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors',
            'hover:bg-accent text-left',
            value ? 'text-foreground' : 'text-muted-foreground'
          )}
        >
          {icon}
          <span className="flex-1">{value ? formatDateDisplay(value) : placeholder}</span>
          {value && (
            <X
              className="w-3.5 h-3.5 opacity-60 hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
              }}
            />
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3" align="start">
        <div className="space-y-3">
          <p className="text-sm font-medium">{label}</p>

          {/* Quick shortcuts */}
          <div className="flex flex-wrap gap-1.5">
            {DATE_SHORTCUTS.map((shortcut) => (
              <button
                key={shortcut.id}
                type="button"
                onClick={() => {
                  onChange(formatDateForInput(shortcut.getDate()))
                  setOpen(false)
                }}
                className={cn(
                  'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors',
                  'bg-secondary hover:bg-secondary/80',
                  shortcut.color
                )}
              >
                {shortcut.icon}
                {shortcut.label}
              </button>
            ))}
          </div>

          {/* Date input */}
          <div>
            <label htmlFor={inputId} className="sr-only">
              {label}
            </label>
            <Input
              id={inputId}
              type="date"
              value={value}
              onChange={(e) => {
                onChange(e.target.value)
                if (e.target.value) setOpen(false)
              }}
              className="w-full"
            />
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

interface PriorityPickerProps {
  value: number
  onChange: (priority: number) => void
}

function PriorityPicker({ value, onChange }: PriorityPickerProps) {
  const [open, setOpen] = useState(false)
  const current = PRIORITY_OPTIONS.find((p) => p.value === value) || PRIORITY_OPTIONS[0]

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors',
            'hover:bg-accent',
            current.color
          )}
        >
          <Flag className={cn('w-4 h-4', value > 0 && 'fill-current')} />
          <span>{current.label}</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-36 p-1" align="start">
        {PRIORITY_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              onChange(option.value)
              setOpen(false)
            }}
            className={cn(
              'flex items-center gap-2 w-full px-3 py-2 rounded-md text-sm transition-colors',
              'hover:bg-accent text-left',
              option.color,
              value === option.value && 'bg-accent'
            )}
          >
            <Flag className={cn('w-4 h-4', option.value > 0 && 'fill-current')} />
            {option.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}

interface TagInputProps {
  value: string[]
  onChange: (tags: string[]) => void
}

function TagInput({ value, onChange }: TagInputProps) {
  const [inputValue, setInputValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const addTag = useCallback(
    (tag: string) => {
      const trimmed = tag.trim().replace(/^#/, '')
      if (trimmed && !value.includes(trimmed)) {
        onChange([...value, trimmed])
      }
      setInputValue('')
    },
    [value, onChange]
  )

  const removeTag = (tag: string) => {
    onChange(value.filter((t) => t !== tag))
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',' || e.key === ' ') {
      e.preventDefault()
      if (inputValue.trim()) {
        addTag(inputValue)
      }
    } else if (e.key === 'Backspace' && !inputValue && value.length > 0) {
      removeTag(value[value.length - 1])
    }
  }

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-1.5 px-3 py-2 rounded-md text-sm',
        'border border-transparent hover:border-border focus-within:border-ring',
        'cursor-text transition-colors'
      )}
    >
      <Tag className="w-4 h-4 text-muted-foreground shrink-0" />

      {value.map((tag) => (
        <span
          key={tag}
          className="flex items-center gap-1 px-2 py-0.5 bg-secondary rounded-full text-xs"
        >
          #{tag}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              removeTag(tag)
            }}
            className="hover:text-destructive"
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}

      <input
        ref={inputRef}
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={() => {
          if (inputValue.trim()) {
            addTag(inputValue)
          }
        }}
        placeholder={value.length === 0 ? 'Add tags...' : ''}
        className="flex-1 min-w-[80px] bg-transparent outline-none text-sm placeholder:text-muted-foreground"
      />
    </div>
  )
}

// ============================================================================
// Main Component
// ============================================================================

interface QuickCaptureProps {
  /** Callback when task is created */
  onTaskCreated?: (task: Partial<Task>) => Promise<void>
}

export function QuickCapture({ onTaskCreated }: QuickCaptureProps) {
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)

  // Form state
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState(0)
  const [dueDate, setDueDate] = useState('')
  const [scheduledDate, setScheduledDate] = useState('')
  const [project, setProject] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)

  const titleInputRef = useRef<HTMLInputElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const projectId = useId()

  // Cmd+K keyboard shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setOpen(true)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Auto-focus on open
  useEffect(() => {
    if (open && titleInputRef.current) {
      setTimeout(() => {
        titleInputRef.current?.focus()
      }, 100)
    }
  }, [open])

  // Auto-expand when typing
  useEffect(() => {
    if (title.length > 0 && !expanded) {
      setExpanded(true)
    }
  }, [title, expanded])

  const resetForm = useCallback(() => {
    setTitle('')
    setDescription('')
    setPriority(0)
    setDueDate('')
    setScheduledDate('')
    setProject('')
    setTags([])
    setExpanded(false)
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!title.trim()) {
      return
    }

    setIsSubmitting(true)
    try {
      // Determine status based on scheduling
      // - If scheduled for today or no schedule: "todo"
      // - If scheduled for future: "inbox" (will become "todo" when scheduled date arrives)
      let status: 'inbox' | 'todo' = 'inbox'
      if (scheduledDate) {
        const scheduled = new Date(scheduledDate)
        const today = new Date()
        // Reset times for day comparison
        scheduled.setHours(0, 0, 0, 0)
        today.setHours(0, 0, 0, 0)
        if (scheduled <= today) {
          status = 'todo'
        }
      }

      const task: Partial<Task> = {
        title: title.trim(),
        description: description.trim() || undefined,
        status,
        source: 'web',
        priority,
        dueAt: dueDate ? new Date(dueDate) : undefined,
        scheduledAt: scheduledDate ? new Date(scheduledDate) : undefined,
        project: project.trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
      }

      if (onTaskCreated) {
        await onTaskCreated(task)
      }

      resetForm()
      setOpen(false)
    } catch (error) {
      console.error('Failed to create task:', error)
      // TODO: Show error toast
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleOpenChange = (newOpen: boolean) => {
    setOpen(newOpen)
    if (!newOpen) {
      // Delay reset to allow close animation
      setTimeout(resetForm, 200)
    }
  }

  const handleQuickDate = (shortcut: DateShortcut) => {
    setScheduledDate(formatDateForInput(shortcut.getDate()))
    if (!expanded) setExpanded(true)
  }

  // Quick submit with Cmd+Enter
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault()
      handleSubmit(e)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className={cn(
          'sm:max-w-[560px] p-0 gap-0 overflow-hidden',
          'transition-all duration-200 ease-out'
        )}
      >
        <form onSubmit={handleSubmit} onKeyDown={handleKeyDown}>
          {/* Title input - always visible */}
          <div className="px-4 pt-4 pb-2">
            <div className="flex items-center gap-3">
              <div className="w-5 h-5 rounded-[4px] border-2 border-muted-foreground/40 shrink-0" />
              <label htmlFor={titleId} className="sr-only">
                Task title
              </label>
              <input
                ref={titleInputRef}
                id={titleId}
                type="text"
                placeholder="New Task"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isSubmitting}
                className={cn(
                  'flex-1 bg-transparent text-lg font-medium outline-none',
                  'placeholder:text-muted-foreground/60'
                )}
              />
            </div>
          </div>

          {/* Expanded fields - visible when expanded */}
          <div
            className={cn(
              'grid transition-all duration-200 ease-out',
              expanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
            )}
          >
            <div className="overflow-hidden">
              <div className="px-4 space-y-3 pb-3">
                {/* Description */}
                <div className="pl-8">
                  <label htmlFor={descriptionId} className="sr-only">
                    Notes
                  </label>
                  <Textarea
                    id={descriptionId}
                    placeholder="Notes"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    disabled={isSubmitting}
                    rows={2}
                    className={cn(
                      'resize-none border-0 p-0 shadow-none focus-visible:ring-0',
                      'placeholder:text-muted-foreground/50 text-sm'
                    )}
                  />
                </div>

                {/* Metadata row */}
                <div className="flex flex-wrap items-center gap-1 pl-5 -ml-1">
                  {/* Scheduled date */}
                  <DatePickerButton
                    label="When"
                    icon={<Calendar className="w-4 h-4" />}
                    value={scheduledDate}
                    onChange={setScheduledDate}
                    placeholder="When"
                  />

                  {/* Due date */}
                  <DatePickerButton
                    label="Deadline"
                    icon={<CalendarDays className="w-4 h-4" />}
                    value={dueDate}
                    onChange={setDueDate}
                    placeholder="Deadline"
                  />

                  {/* Priority */}
                  <PriorityPicker value={priority} onChange={setPriority} />
                </div>

                {/* Tags */}
                <div className="pl-5">
                  <TagInput value={tags} onChange={setTags} />
                </div>

                {/* Project */}
                <div className="pl-5">
                  <div className="flex items-center gap-2 px-3 py-2">
                    <FolderOpen className="w-4 h-4 text-muted-foreground shrink-0" />
                    <label htmlFor={projectId} className="sr-only">
                      Project
                    </label>
                    <input
                      id={projectId}
                      type="text"
                      placeholder="Project"
                      value={project}
                      onChange={(e) => setProject(e.target.value)}
                      disabled={isSubmitting}
                      className={cn(
                        'flex-1 bg-transparent outline-none text-sm',
                        'placeholder:text-muted-foreground/50'
                      )}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Quick date shortcuts - visible when not expanded */}
          {!expanded && (
            <div className="px-4 pb-3">
              <div className="flex items-center gap-2 pl-8">
                {DATE_SHORTCUTS.slice(0, 3).map((shortcut) => (
                  <button
                    key={shortcut.id}
                    type="button"
                    onClick={() => handleQuickDate(shortcut)}
                    className={cn(
                      'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors',
                      'bg-secondary/50 hover:bg-secondary',
                      shortcut.color
                    )}
                  >
                    {shortcut.icon}
                    {shortcut.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center justify-between px-4 py-3 bg-muted/30 border-t">
            <div className="flex items-center gap-2">
              {expanded && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setExpanded(false)}
                  className="text-xs"
                >
                  Collapse
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <p className="text-xs text-muted-foreground mr-2">
                <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px]">Cmd</kbd>
                {' + '}
                <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px]">Enter</kbd>
                {' to save'}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={!title.trim() || isSubmitting}
                className="gap-1.5"
              >
                <Plus className="w-4 h-4" />
                {isSubmitting ? 'Creating...' : 'Add Task'}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
