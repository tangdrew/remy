/**
 * Threads route - Thread list and navigation
 *
 * Displays all threads in a sidebar layout with:
 * - Real-time thread list via Zero queries
 * - Date grouping (Today, Yesterday, This Week, Older)
 * - Search functionality
 * - Thread creation, renaming, and deletion
 * - Navigation to individual thread chat views
 */

import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { nanoid } from 'nanoid'
import { ThreadList } from '@/components/chat/ThreadList'
import { useZero } from '@/components/providers/zero-provider'
import { mutators } from '@/db/mutators'

export const Route = createFileRoute('/threads/')({
  component: ThreadsPage,
})

function ThreadsPage() {
  const navigate = useNavigate()
  const zero = useZero()

  const handleSelectThread = (threadId: string) => {
    // Navigate to the thread chat view
    navigate({ to: `/threads/${threadId}` })
  }

  const handleCreateThread = async () => {
    try {
      const threadId = `thread_${nanoid()}`
      const timestamp = Date.now()

      // Create thread via Zero mutation
      const mutateRequest = mutators.thread.create({
        id: threadId,
        title: 'New Thread',
        sourceType: 'user',
        createdAt: timestamp,
        updatedAt: timestamp,
      })

      await zero.mutate(mutateRequest)

      // Navigate to the new thread
      navigate({ to: `/threads/${threadId}` })
    } catch (error) {
      console.error('Failed to create thread:', error)
    }
  }

  const handleRenameThread = async (threadId: string, newTitle: string) => {
    try {
      const timestamp = Date.now()

      // Update thread title via Zero mutation
      const mutateRequest = mutators.thread.updateTitle({
        id: threadId,
        title: newTitle,
        updatedAt: timestamp,
      })

      await zero.mutate(mutateRequest)
    } catch (error) {
      console.error('Failed to rename thread:', error)
    }
  }

  const handleDeleteThread = async (threadId: string) => {
    try {
      // Delete thread via Zero mutation
      const mutateRequest = mutators.thread.delete(threadId)

      await zero.mutate(mutateRequest)
    } catch (error) {
      console.error('Failed to delete thread:', error)
    }
  }

  return (
    <div className="flex h-full">
      {/* Thread sidebar - full width for now, will be split in Phase 2B */}
      <div className="w-full max-w-md border-r border-border">
        <ThreadList
          onSelectThread={handleSelectThread}
          onCreateThread={handleCreateThread}
          onRenameThread={handleRenameThread}
          onDeleteThread={handleDeleteThread}
        />
      </div>

      {/* Placeholder for chat view - will be implemented in Phase 2B */}
      <div className="flex-1 flex items-center justify-center text-muted-foreground">
        <div className="text-center space-y-2">
          <p className="text-sm">Select a thread to view the conversation</p>
          <p className="text-xs">Chat view coming in Phase 2B</p>
        </div>
      </div>
    </div>
  )
}
