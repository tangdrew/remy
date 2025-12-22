#!/usr/bin/env bun

/**
 * Local Test Script for Remy
 *
 * Tests the full stack locally:
 * 1. Hub with in-memory database
 * 2. Worker with filesystem tools
 * 3. Agent conversation with Claude
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-ant-... bun test-local.ts
 *
 * Or use Claude Max via the API (same key format)
 */

import { AgentRunner } from './packages/hub/src/agent/runner'
import { createDatabase } from './packages/hub/src/db/client'
import { createThread } from './packages/hub/src/db/queries/threads'
import { createServer } from './packages/hub/src/server'
import { WorkerRuntime } from './packages/worker/src/runtime'

async function main() {
  // Check for API key
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    console.error('❌ Please set ANTHROPIC_API_KEY environment variable')
    console.log('\nExample:')
    console.log('  ANTHROPIC_API_KEY=sk-ant-... bun test-local.ts')
    process.exit(1)
  }

  console.log('🚀 Starting Remy local test...\n')

  // 1. Initialize database
  console.log('📦 Initializing database...')
  const db = await createDatabase()
  console.log('✅ Database ready\n')

  // 2. Start hub server
  console.log('🏢 Starting hub server...')
  const server = await createServer({
    db,
    port: 4567,
    hostname: 'localhost',
    verbose: false,
  })
  console.log('✅ Hub server running on http://localhost:4567\n')

  // 3. Start worker (optional for basic test)
  console.log('🔧 Starting worker...')
  process.env.REMY_WORKER_ID = 'test-worker'
  process.env.REMY_WORKER_SECRET = 'test-secret'
  process.env.REMY_HUB_URL = 'http://localhost:4567'

  const worker = new WorkerRuntime()
  await worker.start()
  console.log(`✅ Worker started with ${worker.getStats().toolCount} tools\n`)

  // 4. Create agent runner
  console.log('🤖 Initializing agent...')
  const agent = new AgentRunner(db, {
    apiKey,
    model: 'claude-sonnet-4-20250514', // or claude-3-5-sonnet-20241022
    systemPrompt: 'You are Remy, a helpful AI assistant. Be concise and friendly.',
  })
  console.log('✅ Agent ready\n')

  // 5. Create a thread and run a conversation
  console.log('━'.repeat(50))
  console.log('💬 Starting conversation...')
  console.log('━'.repeat(50))

  const thread = await createThread({
    sourceType: 'user',
    title: 'Test Conversation',
  })
  console.log(`Thread: ${thread.id}\n`)

  // Simple test message
  const userMessage = "Hello! What's 2 + 2? Keep your answer brief."
  console.log(`You: ${userMessage}\n`)

  try {
    const response = await agent.run(thread.id, userMessage)
    console.log(`Remy: ${response}\n`)
  } catch (error) {
    console.error('❌ Agent error:', error)
  }

  // Cleanup
  console.log('━'.repeat(50))
  console.log('🧹 Cleaning up...')
  await worker.stop()
  await server.stop()
  console.log('✅ Done!\n')

  process.exit(0)
}

main().catch((error) => {
  console.error('Fatal error:', error)
  process.exit(1)
})
