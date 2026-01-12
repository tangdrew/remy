/**
 * Server-Sent Events (SSE) Streaming Utilities
 *
 * Provides utilities for creating SSE streams to push real-time updates
 * to clients. Used for streaming AI chat responses and message parts.
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events
 */

/**
 * SSE event structure
 */
export interface SSEEvent {
  /** Event type (e.g., "text", "tool_call", "complete") */
  event?: string
  /** Event data (will be JSON stringified) */
  data: unknown
  /** Event ID for resumption */
  id?: string
  /** Retry timeout in milliseconds */
  retry?: number
}

/**
 * Format an SSE event according to the SSE protocol
 *
 * Format:
 *   event: <event_type>\n
 *   data: <json_data>\n
 *   id: <event_id>\n
 *   \n
 */
export function formatSSEEvent(event: SSEEvent): string {
  const lines: string[] = []

  if (event.event) {
    lines.push(`event: ${event.event}`)
  }

  // Always include data field
  const dataStr = typeof event.data === 'string' ? event.data : JSON.stringify(event.data)
  // Split multi-line data
  for (const line of dataStr.split('\n')) {
    lines.push(`data: ${line}`)
  }

  if (event.id) {
    lines.push(`id: ${event.id}`)
  }

  if (event.retry) {
    lines.push(`retry: ${event.retry}`)
  }

  // End with double newline
  return lines.join('\n') + '\n\n'
}

/**
 * Create an SSE stream writer
 *
 * Returns a TransformStream that accepts SSEEvents and outputs formatted SSE strings.
 * The stream handles proper SSE formatting and keepalives.
 */
export function createSSEStream() {
  let keepaliveInterval: Timer | null = null

  const stream = new TransformStream<SSEEvent, string>(
    {
      start(controller) {
        // Send keepalive comment every 30 seconds to prevent timeout
        keepaliveInterval = setInterval(() => {
          try {
            controller.enqueue(': keepalive\n\n')
          } catch {
            // Stream closed, ignore
          }
        }, 30000)
      },

      transform(event, controller) {
        try {
          controller.enqueue(formatSSEEvent(event))
        } catch (error) {
          console.error('[sse] Error formatting event:', error)
        }
      },

      flush() {
        // Cleanup on stream end
        if (keepaliveInterval) {
          clearInterval(keepaliveInterval)
          keepaliveInterval = null
        }
      },
    },
    undefined,
    undefined
  )

  return stream
}

/**
 * Create an SSE Response with proper headers
 *
 * @param stream ReadableStream of SSE formatted strings
 * @returns Response configured for SSE
 */
export function createSSEResponse(stream: ReadableStream<string>): Response {
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // Disable nginx buffering
    },
  })
}
