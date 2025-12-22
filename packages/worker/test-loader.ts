/**
 * Test for plugin loader with file-based loading
 */

import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadPlugin, loadPlugins, PluginRegistry } from './src/plugins'

// Create temporary test plugin file
const testDir = join(process.cwd(), 'test-plugins')
const pluginPath = join(testDir, 'test-plugin.ts')

const pluginCode = `
import type { ToolPlugin } from '@remy/core'

export default {
  namespace: 'math',
  tools: [
    {
      name: 'multiply',
      description: 'Multiply two numbers',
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
    if (toolName === 'multiply') {
      const { a, b } = args as { a: number; b: number }
      return { result: a * b }
    }
    throw new Error(\`Unknown tool: \${toolName}\`)
  },
} satisfies ToolPlugin
`

async function testLoader() {
  console.log('Testing Plugin Loader...')

  try {
    // Create test plugin file
    mkdirSync(testDir, { recursive: true })
    writeFileSync(pluginPath, pluginCode)
    console.log('✓ Created test plugin file')

    // Test loading from file path
    const plugin = await loadPlugin({
      path: pluginPath,
      enabled: true,
    })
    console.log('✓ Loaded plugin from file path:', plugin.namespace)

    // Test with registry
    const registry = new PluginRegistry()
    registry.register(plugin)
    console.log('✓ Registered loaded plugin')

    // Test execution
    const result = await registry.execute('math:multiply', { a: 6, b: 7 })
    console.log('✓ Executed loaded plugin tool:', result)

    if ((result as any).result !== 42) {
      throw new Error('Unexpected result')
    }

    // Test loading multiple plugins
    const plugins = await loadPlugins([{ path: pluginPath, enabled: true }])
    console.log(`✓ Loaded ${plugins.length} plugin(s) with loadPlugins()`)

    // Cleanup
    await registry.destroy()

    console.log('\n✅ All loader tests passed!')
  } finally {
    // Clean up test files
    rmSync(testDir, { recursive: true, force: true })
  }
}

testLoader().catch((error) => {
  console.error('❌ Test failed:', error)
  rmSync(testDir, { recursive: true, force: true })
  process.exit(1)
})
