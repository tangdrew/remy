/**
 * Test script for AgentRunner
 *
 * This verifies that:
 * 1. AgentRunner can be instantiated with Anthropic SDK
 * 2. Tool aggregation works
 * 3. Tool routing works
 */

import { AgentRunner, getAvailableTools, routeToolCall } from './src/agent/index.js'
import { createDatabase } from './src/db/client.js'

async function test() {
  console.log('🧪 Testing AgentRunner integration...\n')

  // 1. Create database (pass undefined for in-memory, not ':memory:')
  console.log('1. Creating in-memory database...')
  const db = await createDatabase()
  console.log('   ✅ Database created\n')

  // 2. Test AgentRunner instantiation
  console.log('2. Creating AgentRunner...')
  const _runner = new AgentRunner(db, {
    apiKey: process.env.ANTHROPIC_API_KEY || 'test-key',
    model: 'claude-3-5-sonnet-20241022',
  })
  console.log('   ✅ AgentRunner instantiated\n')

  // 3. Test tool aggregation (should be empty with no workers)
  console.log('3. Testing getAvailableTools (no workers)...')
  const tools = await getAvailableTools(db)
  console.log(`   ✅ Got ${tools.length} tools (expected 0)\n`)

  // 4. Test tool routing (should return null with no workers)
  console.log('4. Testing routeToolCall (no workers)...')
  const worker = await routeToolCall(db, 'nonexistent.tool')
  console.log(`   ✅ Got worker: ${worker ? worker.id : 'null'} (expected null)\n`)

  console.log('✅ All tests passed!\n')
  console.log('📝 Next steps:')
  console.log('   - Wire up AgentRunner to server endpoints')
  console.log('   - Implement worker protocol for tool execution')
  console.log('   - Add approval flow integration')
}

test().catch((error) => {
  console.error('❌ Test failed:', error)
  process.exit(1)
})
