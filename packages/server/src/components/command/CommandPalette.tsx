/**
 * CommandPalette component
 * Linear-style command palette (Cmd+K) for quick navigation and actions
 */

import { Command } from 'cmdk'
import {
  Calendar,
  CheckSquare,
  Inbox,
  MessageSquare,
  Plus,
  Search,
  Target,
  Users,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { cn } from '@/lib/utils'
import { useCommand } from '@/hooks/use-command'
import { useQuickCapture } from '@/hooks/use-quick-capture'
import { useZero } from '@/components/providers/zero-provider'

interface CommandPaletteProps {
  className?: string
}

/**
 * Command type definition
 */
interface CommandItem {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  keywords?: string[]
  action: () => void
  group: 'navigation' | 'actions' | 'contextual'
}

/**
 * CommandPalette - Main component
 */
export function CommandPalette({ className }: CommandPaletteProps) {
  const { open, setOpen, recentCommands, addRecentCommand } = useCommand()
  const { setOpen: setQuickCaptureOpen } = useQuickCapture()
  const navigate = useNavigate()
  const router = useRouterState()
  const zero = useZero()
  const [search, setSearch] = useState('')

  // Close on escape key
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
      if (e.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('keydown', down)
    return () => document.removeEventListener('keydown', down)
  }, [setOpen])

  // Clear search when opening
  useEffect(() => {
    if (open) {
      setSearch('')
    }
  }, [open])

  // Navigation commands (G + X pattern from Linear)
  const navigationCommands: CommandItem[] = [
    {
      id: 'goto-threads',
      label: 'Go to Threads',
      icon: MessageSquare,
      keywords: ['g', 't', 'threads', 'chat', 'conversations'],
      action: () => {
        navigate({ to: '/threads' })
        setOpen(false)
        addRecentCommand('goto-threads')
      },
      group: 'navigation',
    },
    {
      id: 'goto-inbox',
      label: 'Go to Inbox',
      icon: Inbox,
      keywords: ['g', 'i', 'inbox', 'tasks'],
      action: () => {
        navigate({ to: '/tasks/inbox' })
        setOpen(false)
        addRecentCommand('goto-inbox')
      },
      group: 'navigation',
    },
    {
      id: 'goto-today',
      label: 'Go to Today',
      icon: Calendar,
      keywords: ['g', 'd', 'today', 'tasks'],
      action: () => {
        navigate({ to: '/tasks/today' })
        setOpen(false)
        addRecentCommand('goto-today')
      },
      group: 'navigation',
    },
    {
      id: 'goto-habits',
      label: 'Go to Habits',
      icon: Target,
      keywords: ['g', 'h', 'habits', 'routines'],
      action: () => {
        navigate({ to: '/habits' })
        setOpen(false)
        addRecentCommand('goto-habits')
      },
      group: 'navigation',
    },
    {
      id: 'goto-tasks',
      label: 'Go to Tasks',
      icon: CheckSquare,
      keywords: ['tasks', 'todo'],
      action: () => {
        navigate({ to: '/tasks' })
        setOpen(false)
        addRecentCommand('goto-tasks')
      },
      group: 'navigation',
    },
    {
      id: 'goto-workers',
      label: 'Go to Workers',
      icon: Users,
      keywords: ['workers', 'agents'],
      action: () => {
        navigate({ to: '/workers' })
        setOpen(false)
        addRecentCommand('goto-workers')
      },
      group: 'navigation',
    },
    {
      id: 'goto-schedules',
      label: 'Go to Schedules',
      icon: Calendar,
      keywords: ['schedules', 'automation'],
      action: () => {
        navigate({ to: '/schedules' })
        setOpen(false)
        addRecentCommand('goto-schedules')
      },
      group: 'navigation',
    },
    // Note: Uncomment when routes are created
    // {
    //   id: 'goto-topology',
    //   label: 'Go to Topology',
    //   icon: Network,
    //   keywords: ['topology', 'network', 'graph'],
    //   action: () => {
    //     navigate({ to: '/topology' })
    //     setOpen(false)
    //     addRecentCommand('goto-topology')
    //   },
    //   group: 'navigation',
    // },
    // {
    //   id: 'goto-settings',
    //   label: 'Go to Settings',
    //   icon: Settings,
    //   keywords: ['settings', 'preferences', 'config'],
    //   action: () => {
    //     navigate({ to: '/settings' })
    //     setOpen(false)
    //     addRecentCommand('goto-settings')
    //   },
    //   group: 'navigation',
    // },
  ]

  // Action commands (C = create, N = new, etc.)
  const actionCommands: CommandItem[] = [
    {
      id: 'new-thread',
      label: 'New Thread',
      icon: Plus,
      keywords: ['c', 'create', 'new', 'thread', 'chat'],
      action: () => {
        navigate({ to: '/threads' })
        setOpen(false)
        addRecentCommand('new-thread')
        // Focus the new thread input after navigation
        setTimeout(() => {
          const input = document.querySelector<HTMLInputElement>('[data-thread-input]')
          input?.focus()
        }, 100)
      },
      group: 'actions',
    },
    {
      id: 'new-task',
      label: 'New Task',
      icon: Plus,
      keywords: ['n', 'new', 'task', 'todo'],
      action: () => {
        setOpen(false)
        addRecentCommand('new-task')
        // Open quick capture modal
        setTimeout(() => {
          setQuickCaptureOpen(true)
        }, 100)
      },
      group: 'actions',
    },
    {
      id: 'focus-search',
      label: 'Focus Search',
      icon: Search,
      keywords: ['/', 'search', 'find'],
      action: () => {
        setOpen(false)
        addRecentCommand('focus-search')
        // Focus global search input
        setTimeout(() => {
          const searchInput = document.querySelector<HTMLInputElement>('[data-search-input]')
          searchInput?.focus()
        }, 100)
      },
      group: 'actions',
    },
  ]

  // Contextual commands based on current route
  const getContextualCommands = (): CommandItem[] => {
    const currentPath = router.location.pathname
    const contextual: CommandItem[] = []

    // Add contextual commands based on route
    if (currentPath.startsWith('/threads')) {
      contextual.push({
        id: 'archive-thread',
        label: 'Archive Thread',
        icon: MessageSquare,
        keywords: ['archive', 'thread'],
        action: async () => {
          setOpen(false)
          addRecentCommand('archive-thread')
          // Archive the current thread
          const threadId = currentPath.split('/threads/')[1]
          if (threadId) {
            try {
              await zero.mutate.threads.update({
                id: threadId,
                archived: true,
              })
              // Navigate back to threads list
              navigate({ to: '/threads' })
            } catch (error) {
              console.error('Failed to archive thread:', error)
            }
          }
        },
        group: 'contextual',
      })
    }

    if (currentPath.startsWith('/tasks')) {
      contextual.push({
        id: 'complete-task',
        label: 'Complete Task',
        icon: CheckSquare,
        keywords: ['complete', 'done', 'task'],
        action: async () => {
          setOpen(false)
          addRecentCommand('complete-task')
          // Complete the currently selected task
          // Look for a selected task element in the DOM
          const selectedTask = document.querySelector<HTMLElement>('[data-task-selected="true"]')
          const taskId = selectedTask?.dataset.taskId
          if (taskId) {
            try {
              await zero.mutate.tasks.update({
                id: taskId,
                status: 'done',
                completed_at: Date.now(),
              })
            } catch (error) {
              console.error('Failed to complete task:', error)
            }
          }
        },
        group: 'contextual',
      })
    }

    return contextual
  }

  // All commands combined
  const allCommands = [...navigationCommands, ...actionCommands, ...getContextualCommands()]

  // Get recent commands with full details
  const recentCommandItems = recentCommands
    .map((id) => allCommands.find((cmd) => cmd.id === id))
    .filter((cmd): cmd is CommandItem => cmd !== undefined)
    .slice(0, 3)

  if (!open) return null

  return (
    <button
      type="button"
      className={cn(
        'fixed inset-0 z-50 bg-background/80 backdrop-blur-sm',
        'data-[state=open]:animate-in data-[state=closed]:animate-out',
        'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
        className
      )}
      data-state={open ? 'open' : 'closed'}
      onClick={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
      }}
      aria-label="Close command palette"
    >
      <div
        className={cn(
          'fixed left-[50%] top-[30%] translate-x-[-50%] translate-y-[-30%]',
          'w-full max-w-[640px] mx-4',
          'data-[state=open]:animate-in data-[state=closed]:animate-out',
          'data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0',
          'data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95'
        )}
        data-state={open ? 'open' : 'closed'}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <Command
          className={cn(
            'rounded-lg border border-border/40 bg-card shadow-2xl overflow-hidden',
            'transition-all duration-200'
          )}
        >
          <div className="flex items-center border-b border-border/40 px-3">
            <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
            <Command.Input
              value={search}
              onValueChange={setSearch}
              placeholder="Type a command or search..."
              className={cn(
                'flex h-11 w-full bg-transparent py-3 text-sm outline-none',
                'placeholder:text-muted-foreground',
                'disabled:cursor-not-allowed disabled:opacity-50'
              )}
            />
            <kbd className="pointer-events-none hidden h-5 select-none items-center gap-1 rounded border border-border/40 bg-muted px-1.5 font-mono text-[10px] font-medium opacity-100 sm:flex">
              <span className="text-xs">ESC</span>
            </kbd>
          </div>

          <Command.List className="max-h-[400px] overflow-y-auto overflow-x-hidden p-2">
            <Command.Empty className="py-6 text-center text-sm text-muted-foreground">
              No results found.
            </Command.Empty>

            {/* Recent Commands */}
            {recentCommandItems.length > 0 && search === '' && (
              <Command.Group
                heading="Recent"
                className="px-2 py-1.5 text-xs font-medium text-muted-foreground"
              >
                {recentCommandItems.map((command) => (
                  <CommandItemComponent key={command.id} command={command} />
                ))}
              </Command.Group>
            )}

            {/* Navigation Commands */}
            <Command.Group
              heading="Navigation"
              className="px-2 py-1.5 text-xs font-medium text-muted-foreground"
            >
              {navigationCommands.map((command) => (
                <CommandItemComponent key={command.id} command={command} />
              ))}
            </Command.Group>

            {/* Action Commands */}
            <Command.Group
              heading="Actions"
              className="px-2 py-1.5 text-xs font-medium text-muted-foreground"
            >
              {actionCommands.map((command) => (
                <CommandItemComponent key={command.id} command={command} />
              ))}
            </Command.Group>

            {/* Contextual Commands */}
            {getContextualCommands().length > 0 && (
              <Command.Group
                heading="Contextual"
                className="px-2 py-1.5 text-xs font-medium text-muted-foreground"
              >
                {getContextualCommands().map((command) => (
                  <CommandItemComponent key={command.id} command={command} />
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </div>
    </button>
  )
}

/**
 * CommandItemComponent - Individual command item
 */
interface CommandItemComponentProps {
  command: CommandItem
}

function CommandItemComponent({ command }: CommandItemComponentProps) {
  const Icon = command.icon

  return (
    <Command.Item
      value={command.label}
      keywords={command.keywords}
      onSelect={command.action}
      className={cn(
        'relative flex cursor-pointer select-none items-center rounded-md px-3 py-2.5 text-sm outline-none',
        'aria-selected:bg-accent aria-selected:text-accent-foreground',
        'transition-colors duration-100',
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-50'
      )}
    >
      <Icon className="mr-3 h-4 w-4 shrink-0" />
      <span>{command.label}</span>
    </Command.Item>
  )
}
