/**
 * Test that exports work correctly
 */
import {
  loadConfig,
  getDefaultConfigPath,
  type WorkerConfig,
  type PluginConfig,
} from '@remy/worker'
import { loadPlugin, loadPlugins, PluginRegistry } from '@remy/worker'

console.log('✓ All exports available:')
console.log('  - loadConfig:', typeof loadConfig)
console.log('  - getDefaultConfigPath:', typeof getDefaultConfigPath)
console.log('  - Default path:', getDefaultConfigPath())
console.log('  - loadPlugin:', typeof loadPlugin)
console.log('  - loadPlugins:', typeof loadPlugins)
console.log('  - PluginRegistry:', typeof PluginRegistry)

// Test type imports
const _config: WorkerConfig = {
  hubUrl: 'http://localhost:4567',
  workerId: 'test',
  workerSecret: 'secret',
  plugins: [],
}

const _plugin: PluginConfig = {
  package: '@remy/tool-test',
  enabled: true,
}

console.log('✓ Types imported successfully')
