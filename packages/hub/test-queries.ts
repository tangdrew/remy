/**
 * Test database queries
 */

import { createDatabase } from './src/db/client'
import {
  createThread,
  getThread,
  listThreads,
  createMessage,
  listMessages,
  createToolCall,
  getToolCall,
  updateToolCall,
} from './src/db/queries'

async function testQueries() {
  console.log('🧪 Testing database queries...\n')

  // Create database in memory
  const db = await createDatabase()

  try {
    // Test Thread queries
    console.log('Testing threads...')
    const thread = await createThread({
      title: 'Test Thread',
      sourceType: 'user',
      sourceId: 'test-user',
    })
    console.log('✓ Created thread:', thread.id)

    const retrieved = await getThread(thread.id)
    console.log('✓ Retrieved thread:', retrieved?.title)

    const threads = await listThreads()
    console.log('✓ Listed threads:', threads.length)

    // Test Message queries
    console.log('\nTesting messages...')
    const message = await createMessage({
      threadId: thread.id,
      role: 'user',
      content: 'Hello, world!',
    })
    console.log('✓ Created message:', message.id)

    const messages = await listMessages(thread.id)
    console.log('✓ Listed messages:', messages.length)

    // Test ToolCall queries
    console.log('\nTesting tool calls...')
    const toolCall = await createToolCall({
      threadId: thread.id,
      tool: 'test-tool',
      arguments: { foo: 'bar' },
    })
    console.log('✓ Created tool call:', toolCall.id)

    const updatedToolCall = await updateToolCall(toolCall.id, {
      status: 'running',
      workerId: 'worker-1',
    })
    console.log('✓ Updated tool call status:', updatedToolCall?.status)

    console.log('\n✅ All tests passed!')
  } catch (error) {
    console.error('❌ Test failed:', error)
    process.exit(1)
  } finally {
    await db.close()
  }
}

testQueries()
