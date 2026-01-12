/**
 * useChatStream Hook
 *
 * React hook for consuming the SSE chat stream from /api/chat.
 * Handles connection management, event parsing, and state updates.
 *
 * Usage:
 *   const { messages, sendMessage, isStreaming } = useChatStream(threadId)
 *   await sendMessage("Hello!")
 */

import { useCallback, useEffect, useRef, useState } from 'react'

interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  status: 'streaming' | 'completed' | 'error'
}

interface UseChatStreamOptions {
  threadId?: string
  onComplete?: (messageId: string) => void
  onError?: (error: string) => void
}

interface UseChatStreamReturn {
  /** Current message list (optimistic updates) */
  messages: Message[]
  /** Send a new message and start streaming */
  sendMessage: (content: string) => Promise<void>
  /** Whether a response is currently streaming */
  isStreaming: boolean
  /** Last error if any */
  error: string | null
}

export function useChatStream(options: UseChatStreamOptions = {}): UseChatStreamReturn {
  const [messages, setMessages] = useState<Message[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Keep track of the current EventSource
  const eventSourceRef = useRef<EventSource | null>(null)

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
    }
  }, [])

  const sendMessage = useCallback(
    async (content: string) => {
      if (!content.trim()) return

      // Generate temporary IDs for optimistic updates
      const userMsgId = `temp-user-${Date.now()}`
      const assistantMsgId = `temp-assistant-${Date.now()}`

      try {
        setError(null)
        setIsStreaming(true)

        // Add user message optimistically
        const userMessage: Message = {
          id: userMsgId,
          role: 'user',
          content,
          status: 'completed',
        }

        setMessages((prev) => [...prev, userMessage])

        // Add empty assistant message
        const assistantMessage: Message = {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          status: 'streaming',
        }

        setMessages((prev) => [...prev, assistantMessage])

        // Send request to chat API
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            threadId: options.threadId,
            message: content,
          }),
        })

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`)
        }

        // Check if response is SSE
        const contentType = response.headers.get('content-type')
        if (!contentType?.includes('text/event-stream')) {
          throw new Error('Expected SSE stream')
        }

        // Process SSE stream
        const reader = response.body?.getReader()
        if (!reader) {
          throw new Error('No response body')
        }

        const decoder = new TextDecoder()
        let buffer = ''

        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break

            buffer += decoder.decode(value, { stream: true })

            // Process complete SSE messages (ending with \n\n)
            const messages = buffer.split('\n\n')
            buffer = messages.pop() || '' // Keep incomplete message in buffer

            for (const message of messages) {
              if (!message.trim() || message.startsWith(':')) continue // Skip keepalive

              const lines = message.split('\n')
              let eventType = 'message'
              let data = ''

              for (const line of lines) {
                if (line.startsWith('event: ')) {
                  eventType = line.slice(7)
                } else if (line.startsWith('data: ')) {
                  data += line.slice(6)
                }
              }

              // Parse event data
              try {
                const eventData = JSON.parse(data)

                if (eventType === 'text' && eventData.delta) {
                  // Update assistant message with delta
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMsgId
                        ? { ...msg, content: msg.content + eventData.delta }
                        : msg
                    )
                  )
                } else if (eventType === 'complete') {
                  // Mark message as complete
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMsgId
                        ? {
                            ...msg,
                            id: eventData.messageId || msg.id,
                            content: eventData.content || msg.content,
                            status: 'completed' as const,
                          }
                        : msg
                    )
                  )
                  options.onComplete?.(eventData.messageId)
                } else if (eventType === 'error') {
                  const errorMsg = eventData.error || 'Unknown error'
                  setError(errorMsg)
                  setMessages((prev) =>
                    prev.map((msg) =>
                      msg.id === assistantMsgId ? { ...msg, status: 'error' as const } : msg
                    )
                  )
                  options.onError?.(errorMsg)
                }
              } catch (err) {
                console.error('[useChatStream] Failed to parse event data:', err)
              }
            }
          }
        } finally {
          reader.releaseLock()
          setIsStreaming(false)
        }
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unknown error'
        console.error('[useChatStream] Error:', err)
        setError(errorMsg)
        setIsStreaming(false)
        options.onError?.(errorMsg)

        // Update assistant message to error state
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMsgId ? { ...msg, status: 'error' as const } : msg
          )
        )
      }
    },
    [options]
  )

  return {
    messages,
    sendMessage,
    isStreaming,
    error,
  }
}
