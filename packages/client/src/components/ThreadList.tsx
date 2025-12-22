/**
 * ThreadList Component
 *
 * Displays list of conversation threads in sidebar
 */

import { TextAttributes } from '@opentui/core'
import { useCallback, useEffect, useState } from 'react'
import { getState, type State, selectThread, subscribe } from '../store'

/**
 * Format date for display
 */
function formatDate(date: Date): string {
  const now = new Date()
  const diff = now.getTime() - date.getTime()
  const days = Math.floor(diff / (1000 * 60 * 60 * 24))

  if (days === 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } else if (days === 1) {
    return 'Yesterday'
  } else if (days < 7) {
    return date.toLocaleDateString([], { weekday: 'short' })
  } else {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
  }
}

/**
 * Get status indicator
 */
function getStatusIndicator(status: string): string {
  switch (status) {
    case 'active':
      return '*'
    case 'completed':
      return '+'
    case 'error':
      return '!'
    case 'cancelled':
      return 'x'
    default:
      return ' '
  }
}

export function ThreadList() {
  const [state, setState] = useState<State>(getState())
  const [selectedIndex, setSelectedIndex] = useState(0)

  // Subscribe to store changes
  useEffect(() => {
    return subscribe(() => setState(getState()))
  }, [])

  const { threads, currentThreadId, focusedPanel } = state
  const isFocused = focusedPanel === 'threads'

  // Handle selection
  const _handleSelect = useCallback(
    (index: number) => {
      const thread = threads[index]
      if (thread) {
        selectThread(thread.id)
      }
    },
    [threads]
  )

  // Update selected index when threads change
  useEffect(() => {
    if (currentThreadId) {
      const index = threads.findIndex((t) => t.id === currentThreadId)
      if (index !== -1) {
        setSelectedIndex(index)
      }
    }
  }, [currentThreadId, threads])

  return (
    <box flexDirection="column" flexGrow={1}>
      {/* Header */}
      <box paddingLeft={1} paddingRight={1} marginBottom={1}>
        <text attributes={TextAttributes.BOLD}>Threads</text>
        <text attributes={TextAttributes.DIM}> ({threads.length})</text>
      </box>

      {/* Thread list */}
      <box flexDirection="column" flexGrow={1} overflow="scroll">
        {threads.length === 0 ? (
          <box paddingLeft={1} paddingRight={1}>
            <text attributes={TextAttributes.DIM}>No threads yet</text>
          </box>
        ) : (
          threads.map((thread, index) => {
            const isSelected = index === selectedIndex
            const isCurrent = thread.id === currentThreadId

            return (
              <box
                key={thread.id}
                paddingLeft={1}
                paddingRight={1}
                backgroundColor={isSelected && isFocused ? 'blue' : isCurrent ? 'gray' : undefined}
              >
                <text attributes={isCurrent ? TextAttributes.BOLD : undefined}>
                  {getStatusIndicator(thread.status)} {thread.title || thread.id.slice(0, 12)}
                </text>
                <text attributes={TextAttributes.DIM}> {formatDate(thread.createdAt)}</text>
              </box>
            )
          })
        )}
      </box>

      {/* Footer hint */}
      {isFocused && (
        <box paddingLeft={1} paddingRight={1} marginTop={1}>
          <text attributes={TextAttributes.DIM}>j/k: navigate | Enter: select | n: new</text>
        </box>
      )}
    </box>
  )
}
