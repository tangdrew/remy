/**
 * Thread Detail Route - Shows chat view for a specific thread
 */

import { createFileRoute } from '@tanstack/react-router'
import { ChatView } from '@/components/chat/ChatView'

export const Route = createFileRoute('/threads/$id')({
  component: ThreadDetailPage,
})

function ThreadDetailPage() {
  const { id } = Route.useParams()

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <ChatView threadId={id} />
    </div>
  )
}
