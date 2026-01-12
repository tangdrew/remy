# Chat Components

React components for the chat interface.

## ApprovalCard

Displays a pending tool approval request with approve/deny actions.

### Features

- Shows tool name, arguments, and status
- Countdown timer for pending approvals
- Approve/Deny action buttons
- Automatic expiration handling
- Color-coded status badges (pending, approved, denied, expired)
- Formatted JSON argument display

### Usage

```tsx
import { ApprovalCard } from '@/components/chat'
import { useQuery } from '@/components/providers/zero-provider'
import type { Approval } from '@remy/core'

function ApprovalList({ threadId }: { threadId: string }) {
  const { data: approvals } = useQuery<Approval[]>((q) =>
    q.approvals.where('thread_id', threadId).orderBy('created_at', 'desc')
  )

  return (
    <div className="space-y-4">
      {approvals?.map((approval) => (
        <ApprovalCard
          key={approval.id}
          approval={approval}
          onApprove={(id) => console.log('Approved:', id)}
          onDeny={(id) => console.log('Denied:', id)}
        />
      ))}
    </div>
  )
}
```

### Integration with Zero Sync

The ApprovalCard component works seamlessly with Zero sync. Approvals are automatically updated in real-time when:

1. A new approval is created (tool call requires approval)
2. An approval status changes (approved/denied)
3. An approval expires

The component uses `submitApprovalDecision` from `@/lib/approval/manager` to submit decisions to the hub.

### Props

| Prop | Type | Description |
|------|------|-------------|
| `approval` | `Approval` | The approval object to display |
| `onApprove?` | `(id: string) => void` | Callback when approval is approved |
| `onDeny?` | `(id: string) => void` | Callback when approval is denied |
| `className?` | `string` | Optional className for styling |

### Status Colors

- **Pending**: Yellow border, light yellow background
- **Approved**: Green border, light green background
- **Denied**: Red border, light red background
- **Expired**: Gray border, dimmed appearance
