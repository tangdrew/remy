/**
 * ThreadItem component
 * Displays a single thread in the sidebar list with Linear-inspired design
 * Supports inline editing of thread titles
 */

import { formatDistanceToNow } from 'date-fns'
import { Check, MoreHorizontal, Pencil, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

interface Thread {
  id: string
  title: string | null
  status: string | null
  createdAt: Date
  updatedAt: Date
}

interface ThreadItemProps {
  thread: Thread
  isSelected?: boolean
  onSelect: (threadId: string) => void
  onRename?: (threadId: string, newTitle: string) => void
  onDelete?: (threadId: string) => void
}

export function ThreadItem({ thread, isSelected, onSelect, onRename, onDelete }: ThreadItemProps) {
  const [isHovered, setIsHovered] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [editValue, setEditValue] = useState(thread.title || '')
  const inputRef = useRef<HTMLInputElement>(null)

  // Focus input when entering edit mode
  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  // Update edit value when thread title changes externally
  useEffect(() => {
    if (!isEditing) {
      setEditValue(thread.title || '')
    }
  }, [thread.title, isEditing])

  const formatDate = (date: Date) => {
    if (!date || !(date instanceof Date) || isNaN(date.getTime())) {
      return ''
    }
    try {
      // Shorten the format: "5m", "2h", "1d" style would be better but simple distance is fine for now
      return formatDistanceToNow(date, { addSuffix: false })
        .replace('about ', '')
        .replace(' hours', 'h')
        .replace(' hour', 'h')
        .replace(' minutes', 'm')
        .replace(' minute', 'm')
        .replace(' days', 'd')
        .replace(' day', 'd')
        .replace('less than a minute', 'now')
    } catch {
      return ''
    }
  }

  const handleStartEdit = () => {
    setEditValue(thread.title || '')
    setIsEditing(true)
  }

  const handleSaveEdit = () => {
    const trimmedValue = editValue.trim()
    if (trimmedValue && trimmedValue !== thread.title) {
      onRename?.(thread.id, trimmedValue)
    }
    setIsEditing(false)
  }

  const handleCancelEdit = () => {
    setEditValue(thread.title || '')
    setIsEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleSaveEdit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      handleCancelEdit()
    }
  }

  const handleDelete = () => {
    onDelete?.(thread.id)
  }

  if (isEditing) {
    return (
      <div className="relative group px-1">
        <div className={cn('w-full px-2.5 py-2 rounded-md', 'bg-accent/60')}>
          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={handleSaveEdit}
              className={cn(
                'flex-1 min-w-0 px-1.5 py-0.5 text-sm bg-background border border-border rounded',
                'focus:outline-none focus:ring-1 focus:ring-ring',
                'text-foreground placeholder:text-muted-foreground'
              )}
              placeholder="Thread name..."
            />
            <button
              type="button"
              onClick={handleSaveEdit}
              className="p-1 text-muted-foreground hover:text-foreground rounded hover:bg-background/50"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleCancelEdit}
              className="p-1 text-muted-foreground hover:text-foreground rounded hover:bg-background/50"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className="relative group px-1"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <button
        type="button"
        onClick={() => onSelect(thread.id)}
        className={cn(
          'w-full px-2.5 py-2 text-left rounded-md transition-all duration-200',
          'hover:bg-accent/40',
          'focus:outline-none focus-visible:ring-1 focus-visible:ring-ring/50',
          isSelected ? 'bg-accent/60 text-foreground font-medium' : 'text-foreground/80',
          'group/item'
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span
              className={cn(
                'text-sm truncate leading-tight',
                isSelected
                  ? 'text-foreground'
                  : 'text-foreground/90 group-hover/item:text-foreground'
              )}
            >
              {thread.title || 'Untitled Thread'}
            </span>

            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground/70">
              <span>{formatDate(thread.createdAt)}</span>
              {thread.status !== 'active' && (
                <>
                  <span>-</span>
                  <span
                    className={cn(
                      'capitalize',
                      thread.status === 'completed' && 'text-green-500/80',
                      thread.status === 'error' && 'text-destructive/80'
                    )}
                  >
                    {thread.status}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Actions dropdown - visible on hover, when selected, or when menu is open */}
          {(isHovered || isSelected || isMenuOpen) && (
            <DropdownMenu open={isMenuOpen} onOpenChange={setIsMenuOpen}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  className={cn(
                    'flex-shrink-0 p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity',
                    'hover:bg-background/80 hover:text-foreground',
                    'focus:opacity-100 focus:outline-none',
                    isMenuOpen && 'opacity-100'
                  )}
                >
                  <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40 bg-popover/95 backdrop-blur-sm">
                <DropdownMenuItem onSelect={handleStartEdit}>
                  <Pencil className="w-3.5 h-3.5 mr-2" />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={handleDelete}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-2" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </button>

      {/* Active indicator line */}
      {isSelected && (
        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-4 bg-primary rounded-r-full" />
      )}
    </div>
  )
}
