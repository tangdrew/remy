/**
 * ToolDetails Component
 *
 * Collapsible component showing tool execution details
 */

import { TextAttributes } from '@opentui/core'
import type { ToolCall } from '@remy/core'
import { useEffect, useState } from 'react'
import { DiffView } from './DiffView'

export interface ToolDetailsProps {
  toolCall: ToolCall
  expanded?: boolean
  onToggle?: () => void
}

// Spinner frames for running status
const SPINNER_FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const FRAME_INTERVAL_MS = 100

/**
 * Get status color based on tool call status
 */
function getStatusColor(status: ToolCall['status']): 'yellow' | 'cyan' | 'green' | 'red' {
  switch (status) {
    case 'pending':
      return 'yellow'
    case 'running':
      return 'cyan'
    case 'completed':
      return 'green'
    case 'failed':
    case 'cancelled':
      return 'red'
  }
}

/**
 * Get status icon/indicator
 */
function getStatusIcon(status: ToolCall['status']): string {
  switch (status) {
    case 'pending':
      return '○'
    case 'running':
      return '◐'
    case 'completed':
      return '✓'
    case 'failed':
      return '✗'
    case 'cancelled':
      return '⊗'
  }
}

/**
 * Calculate duration in milliseconds
 */
function calculateDuration(toolCall: ToolCall): number | null {
  if (!toolCall.startedAt) return null

  const startTime = toolCall.startedAt.getTime()
  const endTime = toolCall.completedAt ? toolCall.completedAt.getTime() : Date.now()

  return endTime - startTime
}

/**
 * Format duration as human-readable string
 */
function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`
  const minutes = Math.floor(ms / 60000)
  const seconds = Math.floor((ms % 60000) / 1000)
  return `${minutes}m ${seconds}s`
}

/**
 * Format JSON with indentation for display
 */
function formatJson(data: unknown): string {
  if (data === null || data === undefined) return 'N/A'
  try {
    return JSON.stringify(data, null, 2)
  } catch {
    return String(data)
  }
}

/**
 * Check if a tool is a file edit tool
 */
function isFileEditTool(toolName: string): boolean {
  const editTools = ['edit', 'write', 'Edit', 'Write']
  return editTools.includes(toolName)
}

/**
 * Check if result contains diff-related content
 */
function hasDiffContent(result: unknown): result is {
  oldContent?: string
  newContent?: string
  diff?: string
  filename?: string
  path?: string
} {
  if (!result || typeof result !== 'object') return false
  const obj = result as Record<string, unknown>
  return (
    (typeof obj.oldContent === 'string' && typeof obj.newContent === 'string') ||
    typeof obj.diff === 'string'
  )
}

export function ToolDetails({ toolCall, expanded = false, onToggle }: ToolDetailsProps) {
  const [frame, setFrame] = useState(0)
  const [currentDuration, setCurrentDuration] = useState<number | null>(null)

  // Spinner animation for running status
  useEffect(() => {
    if (toolCall.status !== 'running') {
      setFrame(0)
      return
    }

    const intervalId = setInterval(() => {
      setFrame((f) => (f + 1) % SPINNER_FRAMES.length)
    }, FRAME_INTERVAL_MS)

    return () => clearInterval(intervalId)
  }, [toolCall.status])

  // Update duration while running
  useEffect(() => {
    if (toolCall.status !== 'running') {
      setCurrentDuration(calculateDuration(toolCall))
      return
    }

    // Update every second
    const intervalId = setInterval(() => {
      setCurrentDuration(calculateDuration(toolCall))
    }, 1000)

    return () => clearInterval(intervalId)
  }, [toolCall])

  const statusColor = getStatusColor(toolCall.status)
  const duration = currentDuration ?? calculateDuration(toolCall)
  const workerId = toolCall.workerId
  const _toolArguments = toolCall.arguments
  const toolResult = toolCall.result
  const toolError = toolCall.error

  return (
    <box flexDirection="column" marginBottom={1}>
      {/* Header - always visible */}
      <box flexDirection="row" gap={1}>
        {/* Expand/collapse indicator */}
        <text attributes={TextAttributes.DIM}>{expanded ? '▼' : '▶'}</text>

        {/* Status indicator */}
        <text fg={statusColor}>
          {toolCall.status === 'running' ? SPINNER_FRAMES[frame] : getStatusIcon(toolCall.status)}
        </text>

        {/* Tool name */}
        <text attributes={TextAttributes.BOLD}>{toolCall.tool}</text>

        {/* Status label */}
        <text fg={statusColor} attributes={TextAttributes.DIM}>
          [{toolCall.status}]
        </text>

        {/* Duration */}
        {duration !== null && (
          <text attributes={TextAttributes.DIM}>{formatDuration(duration)}</text>
        )}
      </box>

      {/* Expanded details */}
      {expanded && (
        <box flexDirection="column" marginLeft={4} marginTop={1}>
          {/* ID */}
          <box flexDirection="row" gap={1}>
            <text attributes={TextAttributes.DIM}>ID:</text>
            <text>{toolCall.id}</text>
          </box>

          {workerId ? (
            <box flexDirection="row" gap={1}>
              <text attributes={TextAttributes.DIM}>Worker:</text>
              <text>{workerId}</text>
            </box>
          ) : null}
          <box flexDirection="column" marginTop={1}>
            <text attributes={TextAttributes.DIM}>Arguments:</text>
            <box marginLeft={2} marginTop={1} borderStyle="single" borderColor="gray" padding={1}>
              <text>{formatJson(toolCall.arguments)}</text>
            </box>
          </box>

          {/* Result (if completed) */}
          {toolCall.status === 'completed' && toolResult !== null ? (
            <box flexDirection="column" marginTop={1}>
              <text fg="green" attributes={TextAttributes.DIM}>
                Result:
              </text>
              {isFileEditTool(toolCall.tool) && hasDiffContent(toolResult) ? (
                <box marginLeft={2} marginTop={1}>
                  <DiffView
                    oldContent={toolResult.oldContent ?? ''}
                    newContent={toolResult.newContent ?? ''}
                    filename={toolResult.filename ?? toolResult.path}
                    mode="auto"
                  />
                </box>
              ) : (
                <box
                  marginLeft={2}
                  marginTop={1}
                  borderStyle="single"
                  borderColor="green"
                  padding={1}
                >
                  <text>{formatJson(toolResult)}</text>
                </box>
              )}
            </box>
          ) : null}

          {/* Error (if failed) */}
          {(toolCall.status === 'failed' || toolCall.status === 'cancelled') &&
          toolError !== null ? (
            <box flexDirection="column" marginTop={1}>
              <text fg="red" attributes={TextAttributes.DIM}>
                Error:
              </text>
              <box marginLeft={2} marginTop={1} borderStyle="single" borderColor="red" padding={1}>
                <text fg="red">{formatJson(toolError)}</text>
              </box>
            </box>
          ) : null}

          {/* Timestamps */}
          <box flexDirection="column" marginTop={1}>
            <text attributes={TextAttributes.DIM}>
              Created: {toolCall.createdAt.toLocaleString()}
            </text>
            {toolCall.startedAt && (
              <text attributes={TextAttributes.DIM}>
                Started: {toolCall.startedAt.toLocaleString()}
              </text>
            )}
            {toolCall.completedAt && (
              <text attributes={TextAttributes.DIM}>
                Completed: {toolCall.completedAt.toLocaleString()}
              </text>
            )}
          </box>
        </box>
      )}
    </box>
  )
}
