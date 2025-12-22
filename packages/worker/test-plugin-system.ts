/**
 * Test for plugin loader and registry
 */

import { loadPlugin, PluginRegistry } from './src/plugins'
import type { ToolPlugin } from '@remy/core'

// Create a mock plugin for testing
const mockPlugin: ToolPlugin = {
  namespace: 'test',
  tools: [
    {
      name: 'echo',
      description: 'Echo back the input',
      inputSchema: {
        type: 'object',
        properties: {
          message: { type: 'string' },
        },
        required: ['message'],
      },
    },
    {
      name: 'add',
      description: 'Add two numbers',
      inputSchema: {
        type: 'object',
        properties: {
          a: { type: 'number' },
          b: { type: 'number' },
        },
        required: ['a', 'b'],
      },
    },
  ],
  async execute(toolName: string, args: unknown) {
    if (toolName === 'echo') {
      const { message } = args as { message: string }
      return { result: message }
    }
    if (toolName === 'add') {
      const { a, b } = args as { a: number; b: number }
      return { result: a + b }
    }
    throw new Error(`Unknown tool: ${toolName}`)
  },
}

async function testRegistry() {
  console.log('Testing PluginRegistry...')

  const registry = new PluginRegistry()

  // Test registration
  registry.register(mockPlugin)
  console.log('✓ Plugin registered')

  // Test plugin retrieval
  const plugin = registry.getPlugin('test')
  if (!plugin) throw new Error('Plugin not found')
  console.log('✓ Plugin retrieved by namespace')

  // Test tool listing
  const tools = registry.getAllTools()
  console.log(
    `✓ Found ${tools.length} tools:`,
    tools.map((t) => t.name)
  )

  // Test tool execution (qualified name)
  const result1 = await registry.execute('test:echo', { message: 'Hello, World!' })
  console.log('✓ Executed test:echo:', result1)

  // Test tool execution (unqualified name)
  const result2 = await registry.execute('add', { a: 5, b: 3 })
  console.log('✓ Executed add:', result2)

  // Test tool lookup
  const echoTool = registry.getTool('test:echo')
  if (!echoTool) throw new Error('Tool not found')
  console.log('✓ Tool retrieved:', echoTool.name)

  // Test stats
  console.log(`✓ Registry size: ${registry.size} plugins, ${registry.toolCount} tools`)

  // Test destroy
  await registry.destroy()
  console.log('✓ Registry destroyed')

  console.log('\n✅ All tests passed!')
}

testRegistry().catch((error) => {
  console.error('❌ Test failed:', error)
  process.exit(1)
})
