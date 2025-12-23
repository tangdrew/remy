/**
 * ChatView Component - Simple text-based message display
 */

import { TextAttributes } from '@opentui/core'
import { useEffect, useState } from 'react'
import { useMessages } from '../hooks/useLiveStore'
import { getState, setInputValue, subscribe, type State } from '../store'

let chatViewCallback: ((action: 'clear') => void) | null = null

export function setChatViewCallback(callback: typeof chatViewCallback) {
  chatViewCallback = callback
}

export function handleChatViewKey(key: {
  name: string
  shift?: boolean
  ctrl?: boolean
  meta?: boolean
}) {
  if (!chatViewCallback) return
  if (key.name === 'escape' && !key.ctrl && !key.meta) {
    chatViewCallback('clear')
  }
}

export interface ChatViewProps {
  sendMessage?: (content: string) => void
}

function formatTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function getRoleInfo(role: string): { name: string; color: string } {
  if (role === 'user') return { name: 'You', color: 'cyan' }
  if (role === 'assistant') return { name: 'Remy', color: 'green' }
  if (role === 'system') return { name: 'System', color: 'yellow' }
  return { name: role, color: 'white' }
}

// Simple word wrap - split text into lines of maxWidth
function wrapText(text: string, maxWidth: number): string[] {
  if (!text) return ['']

  const allLines: string[] = []

  for (const paragraph of text.split('\n')) {
    if (paragraph.length <= maxWidth) {
      allLines.push(paragraph)
      continue
    }

    let line = ''
    for (const word of paragraph.split(' ')) {
      if (line === '') {
        line = word
      } else if (line.length + 1 + word.length <= maxWidth) {
        line = line + ' ' + word
      } else {
        allLines.push(line)
        line = word
      }
    }
    if (line) allLines.push(line)
  }

  return allLines.length > 0 ? allLines : ['']
}

export function ChatView({ sendMessage }: ChatViewProps) {
  const [state, setState] = useState<State>(getState())

  useEffect(() => {
    return subscribe(() => setState(getState()))
  }, [])

  const { currentThreadId, isStreaming, inputValue, focusedPanel } = state
  const messages = useMessages(currentThreadId)
  const isFocused = focusedPanel === 'chat'

  useEffect(() => {
    const callback = (action: 'clear') => {
      if (action === 'clear') setInputValue('')
    }
    setChatViewCallback(callback)
    return () => setChatViewCallback(null)
  }, [])

  if (!currentThreadId) {
    return (
      <box flexDirection="column" flexGrow={1} width="100%" height="100%">
        <box flexGrow={1} alignItems="center" justifyContent="center">
          <text attributes={TextAttributes.DIM}>Select a thread or press n for new</text>
        </box>
      </box>
    )
  }

  return (
    <box flexDirection="column" flexGrow={1} width="100%" height="100%">
      {/* Messages area - takes up remaining space */}
      <box flexDirection="column" flexGrow={1} overflow="scroll" width="100%">
        {messages.length === 0 ? (
          <box flexGrow={1} alignItems="center" justifyContent="center">
            <text attributes={TextAttributes.DIM}>No messages yet. Type below to start.</text>
          </box>
        ) : (
          <box flexDirection="column" width="100%" padding={1}>
            {messages.map((msg, idx) => {
              const { name, color } = getRoleInfo(msg.role)
              const time = formatTime(msg.createdAt)
              const lines = wrapText(msg.content || '', 100)

              return (
                <box key={msg.id} flexDirection="column" width="100%" marginTop={idx > 0 ? 1 : 0}>
                  <text fg={color} attributes={TextAttributes.BOLD}>
                    {name + ' [' + time + ']'}
                  </text>
                  {lines.map((line, lineIdx) => (
                    <text key={msg.id + '-' + String(lineIdx)}>{'  ' + line}</text>
                  ))}
                </box>
              )
            })}

            {isStreaming && (
              <box marginTop={1} width="100%">
                <text fg="yellow" attributes={TextAttributes.DIM}>
                  Thinking...
                </text>
              </box>
            )}
          </box>
        )}
      </box>

      {/* Input area - fixed at bottom */}
      <box
        width="100%"
        borderStyle="single"
        borderColor={isFocused ? 'cyan' : 'gray'}
        paddingLeft={1}
        paddingRight={1}
      >
        <text fg="cyan">{'> '}</text>
        <input
          value={inputValue}
          placeholder="Type message..."
          focused={isFocused}
          onInput={(v) => setInputValue(v)}
          onSubmit={(v) => {
            if (v.trim() && sendMessage) {
              sendMessage(v)
              setInputValue('')
            }
          }}
          flexGrow={1}
        />
      </box>

      {/* Help text */}
      <box width="100%" paddingLeft={1}>
        <text attributes={TextAttributes.DIM}>Enter: send | Tab: panels | Esc: cancel</text>
      </box>
    </box>
  )
}
