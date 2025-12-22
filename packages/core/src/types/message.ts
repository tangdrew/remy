/**
 * Message entity - represents a message in a thread
 */

export type MessageRole = 'user' | 'assistant' | 'system'

export interface Message {
  id: string
  threadId: string
  role: MessageRole
  content: string
  createdAt: Date
}

export interface CreateMessageInput {
  id?: string
  threadId: string
  role: MessageRole
  content: string
}
