/**
 * Thread entity - represents a conversation thread
 */

import type { ToolConfig } from './tool'

export type ThreadStatus = 'active' | 'completed' | 'error' | 'cancelled'
export type ThreadSourceType = 'user' | 'schedule'

export interface Thread {
  id: string
  title: string | null
  status: ThreadStatus
  sourceType: ThreadSourceType
  sourceId: string | null
  isTitleGenerated: boolean
  toolConfig: ToolConfig | null
  createdAt: Date
  updatedAt: Date
}

export interface CreateThreadInput {
  id?: string
  title?: string
  sourceType: ThreadSourceType
  sourceId?: string
}

export interface UpdateThreadInput {
  title?: string
  status?: ThreadStatus
  isTitleGenerated?: boolean
  toolConfig?: ToolConfig | null
}
