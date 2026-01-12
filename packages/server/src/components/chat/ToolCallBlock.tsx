/**
 * ToolCallBlock - Displays a tool call with collapsible result
 *
 * Shows tool execution status with:
 * - Tool name and status indicator
 * - Collapsible section for arguments and results
 * - Loading spinner while executing
 * - Error styling for failed calls
 */

import { CheckCircle, ChevronDown, ChevronRight, Loader2, Terminal, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { cn } from '@/lib/utils'

export type ToolCallStatus = 'calling' | 'success' | 'error'

export interface ToolCall {
  callId: string
  tool: string
  status: ToolCallStatus
  arguments?: unknown
  result?: unknown
  error?: string
}

interface ToolCallBlockProps {
  toolCall: ToolCall
  className?: string
}

/**
 * Format tool name for display
 * Converts "worker-id__tool_name" to "tool_name" and formats nicely
 */
function formatToolName(name: string): string {
  // Remove worker prefix if present (format: "workerId__toolName")
  const toolName = name.includes('__') ? name.split('__').pop() || name : name
  // Convert snake_case to Title Case with spaces
  return toolName
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/**
 * Get a short description based on tool name
 */
function getToolDescription(name: string): string {
  const toolName = name.includes('__') ? name.split('__').pop() || name : name

  const descriptions: Record<string, string> = {
    fs_read: 'Reading file',
    fs_write: 'Writing file',
    fs_list: 'Listing directory',
    fs_search: 'Searching files',
    fs_edit: 'Editing file',
    shell_exec: 'Running command',
    shell_spawn: 'Spawning process',
    shell_kill: 'Killing process',
  }

  return descriptions[toolName] || 'Executing tool'
}

/**
 * Format JSON for display with syntax highlighting-like styling
 */
function formatValue(value: unknown): string {
  if (value === undefined || value === null) {
    return 'null'
  }
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

/**
 * Truncate long text for preview
 */
function truncateText(text: string, maxLength = 100): string {
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength)}...`
}

export function ToolCallBlock({ toolCall, className }: ToolCallBlockProps) {
  const [isOpen, setIsOpen] = useState(false)

  const { tool, status, arguments: args, result, error } = toolCall

  const displayName = formatToolName(tool)
  const description = getToolDescription(tool)

  // Determine status icon and colors
  const statusConfig = {
    calling: {
      icon: <Loader2 className="size-3 animate-spin" />,
      bgColor: 'bg-blue-500/5',
      borderColor: 'border-blue-500/10',
      textColor: 'text-blue-600 dark:text-blue-400',
      label: 'Running...',
    },
    success: {
      icon: <CheckCircle className="size-3" />,
      bgColor: 'bg-emerald-500/5',
      borderColor: 'border-emerald-500/10',
      textColor: 'text-emerald-600 dark:text-emerald-400',
      label: 'Completed',
    },
    error: {
      icon: <XCircle className="size-3" />,
      bgColor: 'bg-red-500/5',
      borderColor: 'border-red-500/10',
      textColor: 'text-red-600 dark:text-red-400',
      label: 'Failed',
    },
  }

  const config = statusConfig[status]

  // Format result preview
  const resultPreview = error
    ? truncateText(error, 60)
    : result
      ? truncateText(formatValue(result), 60)
      : null

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <div
        className={cn(
          'rounded-md border transition-all duration-200',
          isOpen ? 'bg-card shadow-sm' : 'bg-transparent border-transparent hover:bg-muted/50',
          className
        )}
      >
        {/* Header - Always visible */}
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className={cn(
              'flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs',
              'transition-colors rounded-md',
              'focus:outline-none focus-visible:ring-1 focus-visible:ring-primary/50'
            )}
          >
            {/* Tool icon */}
            <div className={cn('p-1 rounded bg-muted text-muted-foreground')}>
              <Terminal className="size-3" />
            </div>

            {/* Tool name and status */}
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <span className="font-medium text-foreground/90">{displayName}</span>

              {/* Preview of result when collapsed */}
              {!isOpen && resultPreview && status !== 'calling' && (
                <span className="text-muted-foreground/60 truncate max-w-[200px]">
                  — {resultPreview}
                </span>
              )}
            </div>

            <div className={cn('flex items-center gap-1.5', config.textColor)}>
              {status === 'calling' ? (
                <span className="text-[10px] uppercase tracking-wider font-medium opacity-70">
                  {config.label}
                </span>
              ) : null}
              {config.icon}
            </div>

            {/* Expand/Collapse indicator */}
            <div className="text-muted-foreground/50">
              {isOpen ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
            </div>
          </button>
        </CollapsibleTrigger>

        {/* Collapsible content */}
        <CollapsibleContent>
          <div className="px-2 pb-2 pt-0 space-y-2 ml-7">
            {/* Arguments section */}
            {args !== undefined && args !== null && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Arguments
                </p>
                <pre className="text-xs bg-black/5 dark:bg-white/5 rounded-md p-2 overflow-x-auto">
                  <code className="text-foreground/80">{formatValue(args)}</code>
                </pre>
              </div>
            )}

            {/* Result section */}
            {(result || error) && (
              <div className="space-y-1">
                <p
                  className={cn(
                    'text-xs font-medium uppercase tracking-wide',
                    error ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'
                  )}
                >
                  {error ? 'Error' : 'Result'}
                </p>
                <pre
                  className={cn(
                    'text-xs rounded-md p-2 overflow-x-auto max-h-64 overflow-y-auto',
                    error
                      ? 'bg-red-500/10 text-red-700 dark:text-red-300'
                      : 'bg-black/5 dark:bg-white/5 text-foreground/80'
                  )}
                >
                  <code>{error || formatValue(result)}</code>
                </pre>
              </div>
            )}

            {/* Waiting message while calling */}
            {status === 'calling' && !result && !error && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" />
                {description}...
              </div>
            )}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  )
}

/**
 * Container for multiple tool calls
 */
interface ToolCallListProps {
  toolCalls: ToolCall[]
  className?: string
}

export function ToolCallList({ toolCalls, className }: ToolCallListProps) {
  if (toolCalls.length === 0) return null

  return (
    <div className={cn('space-y-2', className)}>
      {toolCalls.map((toolCall) => (
        <ToolCallBlock key={toolCall.callId} toolCall={toolCall} />
      ))}
    </div>
  )
}
