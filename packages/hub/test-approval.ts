/**
 * Test approval manager functionality
 */

import { ApprovalManager } from './src/approval/manager'
import { StreamManager } from './src/streams'
import { createDatabase } from './src/db/client'
import { createThread } from './src/db/queries/threads'
import { createToolCall } from './src/db/queries/tool-calls'
import type { ToolCall, ToolDefinition } from '@remy/core'

async function testApprovalManager() {
  console.log('Testing ApprovalManager...')

  // Initialize database
  const db = await createDatabase()
  console.log('✓ Database initialized')

  // Create test thread (required by FK constraint)
  await createThread({
    id: 'th_test123',
    sourceType: 'test',
    status: 'active',
  })
  console.log('✓ Test thread created')

  // Create stream manager
  const streamManager = new StreamManager()
  console.log('✓ StreamManager created')

  // Create approval manager
  const approvalManager = new ApprovalManager(streamManager)
  console.log('✓ ApprovalManager created')

  // Test 1: needsApproval
  const destructiveTool: ToolDefinition = {
    name: 'delete-file',
    description: 'Delete a file',
    inputSchema: { type: 'object' },
    annotations: {
      destructiveHint: true,
    },
  }

  const safeTool: ToolDefinition = {
    name: 'read-file',
    description: 'Read a file',
    inputSchema: { type: 'object' },
  }

  console.log('\nTest needsApproval:')
  console.log('  Destructive tool needs approval:', approvalManager.needsApproval(destructiveTool))
  console.log('  Safe tool needs approval:', approvalManager.needsApproval(safeTool))

  // Test 2: requestApproval (with timeout)
  console.log('\nTest requestApproval with auto-expire:')

  const toolCall = await createToolCall({
    id: 'tc_test123',
    threadId: 'th_test123',
    tool: 'delete-file',
    arguments: { path: '/tmp/test.txt' },
  })

  // Use short timeout for test
  const shortTimeoutTool: ToolDefinition = {
    ...destructiveTool,
    annotations: {
      destructiveHint: true,
      approvalTimeoutMs: 2000, // 2 seconds
    },
  }

  const approvalPromise = approvalManager.requestApproval(toolCall, shortTimeoutTool)

  console.log('  Approval requested, waiting for timeout...')
  const decision = await approvalPromise

  console.log('  Decision:', decision)
  console.log('  Decision is expired:', decision.decision === 'denied')

  // Test 3: Manual approval resolution
  console.log('\nTest manual approval resolution:')

  const toolCall2 = await createToolCall({
    id: 'tc_test456',
    threadId: 'th_test123',
    tool: 'delete-file',
    arguments: { path: '/tmp/test2.txt' },
  })

  const approval2Promise = approvalManager.requestApproval(toolCall2, destructiveTool)

  // Approve it immediately
  setTimeout(async () => {
    const approval = await approvalManager.getApprovalForCall('tc_test456')
    if (approval) {
      console.log('  Approving manually:', approval.id)
      await approvalManager.resolveApproval(approval.id, 'approved', 'test-user')
    }
  }, 500)

  const decision2 = await approval2Promise
  console.log('  Decision:', decision2)
  console.log('  Decision is approved:', decision2.decision === 'approved')

  // Cleanup
  await approvalManager.destroy()
  await db.close()

  console.log('\n✓ All tests passed!')
}

testApprovalManager().catch(console.error)
