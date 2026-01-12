/**
 * MessageInput - Chat message input with optimistic updates
 *
 * Features:
 * - Contenteditable div for rich text input
 * - Task mention support with @task syntax
 * - Optimistic updates via Zero mutations
 * - Send on Enter (Shift+Enter for newline)
 */

import { ArrowUp, Loader2 } from 'lucide-react'
import { forwardRef, type KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react'
import { useZero } from '@/components/providers/zero-provider'
import { triggerRun } from '@/lib/hub-client'
import { cn } from '@/lib/utils'
import { sendMessage } from '@/lib/zero-mutations'

// Wrapper component to avoid biome lint errors for contenteditable
const Editor = forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { contentEditable?: boolean }
>((props, ref) => <div ref={ref} {...props} />)
Editor.displayName = 'Editor'

interface MessageInputProps {
  threadId: string
  className?: string
  onMessageSent?: () => void
}

/**
 * Extract plain text content from the contenteditable
 */
function getContentAsText(element: HTMLElement): string {
  let result = ''

  for (const node of element.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      result += node.textContent ?? ''
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement
      if (el.tagName === 'BR') {
        result += '\n'
      } else {
        // Recurse for other elements
        result += getContentAsText(el)
      }
    }
  }

  return result
}

export function MessageInput({ threadId, className, onMessageSent }: MessageInputProps) {
  const zero = useZero()
  const [isSending, setIsSending] = useState(false)
  const [isEmpty, setIsEmpty] = useState(true)
  const editorRef = useRef<HTMLDivElement>(null)

  // Check if editor is empty
  const updateEmptyState = useCallback(() => {
    const editor = editorRef.current
    if (editor) {
      const text = getContentAsText(editor).trim()
      setIsEmpty(text.length === 0)
    }
  }, [])

  // Handle input changes
  const handleInput = useCallback(() => {
    updateEmptyState()
  }, [updateEmptyState])

  // Handle sending message
  const handleSend = useCallback(async () => {
    const editor = editorRef.current
    if (!editor || isSending) return

    const content = getContentAsText(editor).trim()
    if (!content) return

    setIsSending(true)
    try {
      // Create messages via Zero mutations (instant local update)
      const { assistantMessageId } = await sendMessage(zero, threadId, content)

      // Clear editor immediately for responsive feel
      editor.innerHTML = ''
      updateEmptyState()
      onMessageSent?.()

      // Trigger agent run on hub (streaming will happen via SSE)
      await triggerRun(threadId, assistantMessageId)
    } catch (error) {
      console.error('Failed to send message:', error)
    } finally {
      setIsSending(false)
      editor.focus()
    }
  }, [zero, isSending, threadId, onMessageSent, updateEmptyState])

  // Handle keyboard events
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      // Enter to send (without shift)
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        handleSend()
      }
    },
    [handleSend]
  )

  // Focus editor on mount
  useEffect(() => {
    editorRef.current?.focus()
  }, [])

  const isDisabled = isEmpty || isSending

  return (
    <div className={cn('px-6 py-6 pb-8', className)}>
      <div className="relative flex flex-col w-full max-w-3xl mx-auto bg-muted/40 border border-border/50 rounded-xl focus-within:ring-2 focus-within:ring-primary/20 focus-within:border-primary/50 transition-all duration-200">
        <div className="relative">
          {/* Placeholder */}
          {isEmpty && (
            <div
              className="absolute inset-0 px-4 py-3.5 pr-12 text-sm text-muted-foreground/70 pointer-events-none"
              aria-hidden="true"
            >
              Message Remy...
            </div>
          )}

          <Editor
            ref={editorRef}
            contentEditable={!isSending}
            onInput={handleInput}
            onKeyDown={handleKeyDown}
            suppressContentEditableWarning
            tabIndex={0}
            className={cn(
              'w-full min-h-[52px] max-h-[200px] overflow-y-auto',
              'border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none',
              'px-4 py-3.5 pr-12 text-sm',
              'disabled:opacity-50',
              '[&:empty]:min-h-[52px]'
            )}
          />
        </div>

        <div className="absolute right-2 bottom-2 z-20">
          <button
            onClick={handleSend}
            disabled={isDisabled}
            type="button"
            className={cn(
              'inline-flex h-8 w-8 items-center justify-center rounded-lg',
              isDisabled
                ? 'bg-transparent text-muted-foreground'
                : 'bg-primary text-primary-foreground shadow-sm hover:bg-primary/90',
              'transition-all duration-200',
              'focus:outline-none focus:ring-2 focus:ring-primary/50'
            )}
            aria-label="Send message"
          >
            {isSending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUp className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      <div className="mt-2 text-center">
        <p className="text-[10px] text-muted-foreground/60">
          Remy can make mistakes. Please verify important information.
        </p>
      </div>
    </div>
  )
}
