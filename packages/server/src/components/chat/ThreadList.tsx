/**
 * ThreadList component
 * Displays a list of threads with real-time updates via Zero
 * Features: search, date grouping (Today, Yesterday, This Week, Older), Linear-inspired design
 */

import { isThisWeek, isToday, isYesterday } from 'date-fns'
import { MessageSquarePlus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useThreads } from '@/hooks/use-threads'
import { cn } from '@/lib/utils'
import { ThreadItem } from './ThreadItem'

interface ThreadListProps {
  selectedThreadId?: string
  onSelectThread?: (threadId: string) => void
  onCreateThread?: () => void
  onRenameThread?: (threadId: string, newTitle: string) => void
  onDeleteThread?: (threadId: string) => void
  className?: string
}

type ThreadGroup = 'Today' | 'Yesterday' | 'This Week' | 'Older'

export function ThreadList({
  selectedThreadId,
  onSelectThread,
  onCreateThread,
  onRenameThread,
  onDeleteThread,
  className,
}: ThreadListProps) {
  const threads = useThreads()
  const [isCreating, setIsCreating] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const handleNewThread = async () => {
    if (isCreating) return

    try {
      setIsCreating(true)
      onCreateThread?.()
    } catch (error) {
      console.error('Failed to create thread:', error)
    } finally {
      setIsCreating(false)
    }
  }

  const handleSelectThread = (threadId: string) => {
    onSelectThread?.(threadId)
  }

  const handleRename = async (threadId: string, newTitle: string) => {
    try {
      onRenameThread?.(threadId, newTitle)
    } catch (error) {
      console.error('Failed to rename thread:', error)
    }
  }

  const handleDelete = async (threadId: string) => {
    try {
      onDeleteThread?.(threadId)
      // If the deleted thread was selected, clear the selection
      if (selectedThreadId === threadId) {
        onSelectThread?.('')
      }
    } catch (error) {
      console.error('Failed to delete thread:', error)
    }
  }

  // Group threads by date
  const groupedThreads = useMemo(() => {
    const filteredThreads = threads.filter((thread) => {
      if (!searchQuery.trim()) return true
      const query = searchQuery.toLowerCase()
      return thread.title?.toLowerCase().includes(query) || thread.id.toLowerCase().includes(query)
    })

    const sortedThreads = [...filteredThreads].sort((a, b) => {
      const aTime = a.createdAt?.getTime?.() ?? 0
      const bTime = b.createdAt?.getTime?.() ?? 0
      return (isNaN(bTime) ? 0 : bTime) - (isNaN(aTime) ? 0 : aTime)
    })

    const groups: Record<ThreadGroup, typeof sortedThreads> = {
      Today: [],
      Yesterday: [],
      'This Week': [],
      Older: [],
    }

    for (const thread of sortedThreads) {
      if (!thread.createdAt || isNaN(thread.createdAt.getTime())) {
        groups.Older.push(thread)
        continue
      }

      if (isToday(thread.createdAt)) {
        groups.Today.push(thread)
      } else if (isYesterday(thread.createdAt)) {
        groups.Yesterday.push(thread)
      } else if (isThisWeek(thread.createdAt, { weekStartsOn: 1 })) {
        groups['This Week'].push(thread)
      } else {
        groups.Older.push(thread)
      }
    }

    return groups
  }, [threads, searchQuery])

  const hasThreads = threads.length > 0
  const hasFilteredThreads = Object.values(groupedThreads).some((group) => group.length > 0)

  return (
    <div className={cn('flex flex-col h-full bg-card/50', className)}>
      {/* Header Area */}
      <div className="flex flex-col gap-2 p-3 pb-0">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Threads
          </span>
          <button
            type="button"
            onClick={handleNewThread}
            disabled={isCreating}
            className={cn(
              'p-1 text-muted-foreground hover:text-foreground hover:bg-accent/50 rounded-sm transition-colors',
              'focus:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              'disabled:opacity-50'
            )}
            title="New Thread"
          >
            <MessageSquarePlus className="w-4 h-4" />
          </button>
        </div>

        {/* Search input */}
        <div className="relative group">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground group-focus-within:text-foreground transition-colors" />
          <input
            type="search"
            placeholder="Search..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className={cn(
              'w-full h-8 pl-8 pr-3 text-sm bg-transparent border border-transparent rounded-md',
              'text-foreground placeholder:text-muted-foreground/50',
              'hover:bg-accent/30 focus:bg-accent/50 focus:border-border/50',
              'transition-all duration-200 outline-none'
            )}
          />
        </div>
      </div>

      {/* Thread list */}
      <ScrollArea className="flex-1 mt-2 min-h-0">
        <div className="px-2 pb-2">
          {!hasThreads ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 space-y-3 text-center">
              <div className="p-3 rounded-full bg-accent/20">
                <MessageSquarePlus className="w-5 h-5 text-muted-foreground" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">No threads</p>
                <p className="text-xs text-muted-foreground">Start a conversation to get help.</p>
              </div>
              <button
                type="button"
                onClick={handleNewThread}
                className="text-xs text-primary hover:underline"
              >
                Create New Thread
              </button>
            </div>
          ) : !hasFilteredThreads ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No threads match "{searchQuery}"
            </div>
          ) : (
            <div className="space-y-4">
              {(Object.keys(groupedThreads) as ThreadGroup[]).map((groupName) => {
                const groupThreads = groupedThreads[groupName]
                if (groupThreads.length === 0) return null

                return (
                  <div key={groupName} className="space-y-1">
                    <h3 className="px-3 py-1 text-[10px] font-semibold text-muted-foreground/70 uppercase tracking-widest">
                      {groupName}
                    </h3>
                    <div className="space-y-[1px]">
                      {groupThreads.map((thread) => (
                        <ThreadItem
                          key={thread.id}
                          thread={thread}
                          isSelected={thread.id === selectedThreadId}
                          onSelect={handleSelectThread}
                          onRename={handleRename}
                          onDelete={handleDelete}
                        />
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
