/**
 * Remy Client TUI
 *
 * Terminal-based UI for interacting with Remy PACS hub
 */

import { createCliRenderer, TextAttributes } from '@opentui/core'
import { createRoot } from '@opentui/react'
import { ThreadList } from './components/ThreadList'
import { ChatView } from './components/ChatView'
import { WorkerStatus } from './components/WorkerStatus'
import { ApprovalModal } from './components/ApprovalModal'
import { useConnection } from './hooks/useConnection'
import { getState, subscribe, setInputValue, setFocusedPanel, selectThread } from './store'
import { useState, useEffect, useCallback } from 'react'
import type { State } from './store'

/**
 * Get connection options from environment
 */
function getConnectionOptions() {
  return {
    hubUrl: process.env.REMY_HUB_URL || 'http://localhost:4567',
    clientId: process.env.REMY_CLIENT_ID || 'cl_default',
    clientSecret: process.env.REMY_CLIENT_SECRET || 'remy_ck_dev',
  }
}

/**
 * Main App component
 */
function App() {
  const [state, setState] = useState<State>(getState())
  const connectionOptions = getConnectionOptions()
  const { send } = useConnection(connectionOptions)

  // Subscribe to store changes
  useEffect(() => {
    return subscribe(() => setState(getState()))
  }, [])

  const { pendingApprovals } = state

  /**
   * Handle approval decision
   */
  const handleApprove = useCallback(
    (approvalId: string) => {
      send({
        type: 'approval.resolve',
        approvalId,
        decision: 'approved',
      }).catch(console.error)
    },
    [send]
  )

  const handleDeny = useCallback(
    (approvalId: string) => {
      send({
        type: 'approval.resolve',
        approvalId,
        decision: 'denied',
      }).catch(console.error)
    },
    [send]
  )

  return (
    <box flexDirection="row" width="100%" height="100%">
      {/* Sidebar */}
      <box width={35} borderStyle="single" flexDirection="column">
        <ThreadList />
        <WorkerStatus />
      </box>

      {/* Main content */}
      <box flexGrow={1} flexDirection="column">
        <ChatView />
      </box>

      {/* Approval modal overlay */}
      {pendingApprovals.length > 0 && (
        <ApprovalModal onApprove={handleApprove} onDeny={handleDeny} />
      )}
    </box>
  )
}

/**
 * Entry point
 */
async function main() {
  const renderer = await createCliRenderer()
  const root = createRoot(renderer)

  root.render(<App />)

  // Handle cleanup on exit
  process.on('SIGINT', () => {
    root.unmount()
    process.exit(0)
  })

  process.on('SIGTERM', () => {
    root.unmount()
    process.exit(0)
  })
}

main().catch(console.error)
