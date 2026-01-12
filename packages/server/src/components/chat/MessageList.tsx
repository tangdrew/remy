/**
 * MessageList - Scrollable list of messages for a thread
 * Handles auto-scroll behavior and message rendering
 */

import { useEffect, useRef, useState } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { MessageBubble } from './MessageBubble'

interface Message {
  id: string
  thread_id: string
  role: string
  content: string
  status: string | null
  error: string | null
  created_at: number | null
}

interface MessageListProps {
  messages: Message[]
}

export function MessageList({ messages }: MessageListProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const [userHasScrolledUp, setUserHasScrolledUp] = useState(false)
  const previousMessageCount = useRef(0)

  // Track if user has scrolled up by attaching listener to the actual viewport
  useEffect(() => {
    const scrollAreaRoot = scrollAreaRef.current
    // Radix UI ScrollArea viewport selector
    const viewport = scrollAreaRoot?.querySelector(
      '[data-radix-scroll-area-viewport]'
    ) as HTMLElement

    if (!viewport) return

    const handleScroll = () => {
      const { scrollTop, scrollHeight, clientHeight } = viewport
      // Consider "at bottom" if within 20px of the bottom
      const isAtBottom = scrollHeight - scrollTop - clientHeight < 20
      setUserHasScrolledUp(!isAtBottom)
    }

    viewport.addEventListener('scroll', handleScroll)
    return () => viewport.removeEventListener('scroll', handleScroll)
  }, [])

  // Smart auto-scroll: scroll to bottom on new messages
  useEffect(() => {
    if (messages.length === 0) return

    // Scroll to bottom if:
    // 1. New messages arrived (count increased)
    // 2. User hasn't scrolled up (initial load or staying at bottom)
    const hasNewMessages = messages.length > previousMessageCount.current
    previousMessageCount.current = messages.length

    if ((hasNewMessages && !userHasScrolledUp) || !userHasScrolledUp) {
      // Small timeout to ensure DOM is updated
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
      }, 100)
    }
  }, [messages, userHasScrolledUp])

  return (
    <ScrollArea ref={scrollAreaRef} className="h-full w-full">
      <div className="flex flex-col max-w-3xl mx-auto pb-4" style={{ minHeight: '100%' }}>
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}
        <div ref={messagesEndRef} className="h-4" />
      </div>
    </ScrollArea>
  )
}
