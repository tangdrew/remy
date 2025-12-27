#!/usr/bin/env bun
/**
 * Test that package exports work correctly
 */

import { FsPlugin, ShellPlugin } from './packages/tools/src/index.ts'
import { WorkerRuntime } from './packages/worker/src/index.ts'

console.log('✓ Main exports work')
console.log('✓ WorkerRuntime:', typeof WorkerRuntime)
console.log('✓ FsPlugin:', typeof FsPlugin)
console.log('✓ ShellPlugin:', typeof ShellPlugin)

// Test instantiation
const runtime = new WorkerRuntime()
const fsPlugin = new FsPlugin()
const shellPlugin = new ShellPlugin()

console.log('✓ WorkerRuntime instance:', runtime.getState())
console.log('✓ FsPlugin namespace:', fsPlugin.namespace)
console.log('✓ ShellPlugin namespace:', shellPlugin.namespace)

console.log('\n✅ All package exports verified!')
