import { useEffect, useState } from 'react'
import { getMessageStreamUrl } from '../lib/hub-client'

interface StreamedPart {
  index: number
  type: 'text' | 'tool_call' | 'tool_result' | 'reasoning'
  status: 'pending' | 'streaming' | 'completed' | 'error'
  content?: string
  toolCallId?: string
  toolName?: string
  arguments?: unknown
  result?: unknown
  error?: unknown
}

export function useMessageStream(messageId: string | null, messageStatus: string) {
  const [parts, setParts] = useState<Map<number, StreamedPart>>(new Map())
  const [isConnected, setIsConnected] = useState(false)

  useEffect(() => {
    if (!messageId || messageStatus !== 'streaming') {
      setParts(new Map())
      return
    }

    const eventSource = new EventSource(getMessageStreamUrl(messageId))
    
    eventSource.onopen = () => setIsConnected(true)
    
    eventSource.addEventListener('part', (e) => {
      const data = JSON.parse(e.data)
      setParts((prev) => {
        const next = new Map(prev)
        next.set(data.index, { ...next.get(data.index), ...data })
        return next
      })
    })
    
    eventSource.addEventListener('delta', (e) => {
      const { index, delta } = JSON.parse(e.data)
      setParts((prev) => {
        const next = new Map(prev)
        const part = next.get(index)
        if (part) {
          next.set(index, { 
            ...part, 
            content: (part.content || '') + delta 
          })
        }
        return next
      })
    })
    
    eventSource.addEventListener('part_done', (e) => {
      const { index } = JSON.parse(e.data)
      setParts((prev) => {
        const next = new Map(prev)
        const part = next.get(index)
        if (part) {
          next.set(index, { ...part, status: 'completed' })
        }
        return next
      })
    })
    
    eventSource.addEventListener('complete', () => {
      eventSource.close()
      setIsConnected(false)
    })
    
    eventSource.addEventListener('error', () => {
      eventSource.close()
      setIsConnected(false)
    })
    
    return () => eventSource.close()
  }, [messageId, messageStatus])
  
  return { parts, isConnected }
}
