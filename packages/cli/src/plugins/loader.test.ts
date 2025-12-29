/**
 * Plugin Loader Tests
 */

import { describe, expect, test, beforeEach, afterEach } from 'bun:test'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parsePluginFile, loadPluginConfigs } from './loader'

describe('parsePluginFile', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'plugin-loader-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  test('parses complete plugin config', async () => {
    const content = `---
plugin: "@remy/tools"
export: ObsidianPlugin
enabled: true
config:
  vaultPath: ~/my-vault
  timezone: America/Los_Angeles
---

# Notes about this plugin
`

    const filePath = join(tempDir, 'obsidian.md')
    await writeFile(filePath, content)

    const config = await parsePluginFile(filePath)

    expect(config.key).toBe('obsidian')
    expect(config.plugin).toBe('@remy/tools')
    expect(config.export).toBe('ObsidianPlugin')
    expect(config.enabled).toBe(true)
    expect(config.config.timezone).toBe('America/Los_Angeles')
  })

  test('expands ~ in config paths', async () => {
    const content = `---
plugin: "@remy/tools"
export: TestPlugin
config:
  somePath: ~/Documents/test
---
`

    const filePath = join(tempDir, 'test.md')
    await writeFile(filePath, content)

    const config = await parsePluginFile(filePath)

    // Should expand ~ to home directory
    expect(config.config.somePath).not.toContain('~')
    expect(config.config.somePath).toContain(process.env.HOME || '')
  })

  test('uses defaults for optional fields', async () => {
    const content = `---
plugin: some-package
---
`

    const filePath = join(tempDir, 'minimal.md')
    await writeFile(filePath, content)

    const config = await parsePluginFile(filePath)

    expect(config.export).toBe('default')
    expect(config.enabled).toBe(true)
    expect(config.config).toEqual({})
  })

  test('throws error when plugin field missing', async () => {
    const content = `---
export: SomePlugin
---
`

    const filePath = join(tempDir, 'invalid.md')
    await writeFile(filePath, content)

    await expect(parsePluginFile(filePath)).rejects.toThrow("'plugin' field is required")
  })
})

describe('loadPluginConfigs', () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'plugin-loader-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  test('loads all enabled .md files', async () => {
    await writeFile(
      join(tempDir, 'plugin-a.md'),
      `---
plugin: package-a
enabled: true
---
`
    )
    await writeFile(
      join(tempDir, 'plugin-b.md'),
      `---
plugin: package-b
enabled: false
---
`
    )

    const configs = await loadPluginConfigs(tempDir)

    // Only enabled plugin should be loaded
    expect(configs.length).toBe(1)
    expect(configs[0].key).toBe('plugin-a')
  })

  test('returns empty array for non-existent directory', async () => {
    const configs = await loadPluginConfigs('/nonexistent/path')
    expect(configs).toEqual([])
  })

  test('skips invalid files and continues', async () => {
    await writeFile(
      join(tempDir, 'valid.md'),
      `---
plugin: valid-package
---
`
    )
    await writeFile(
      join(tempDir, 'invalid.md'),
      `---
# Missing plugin field
---
`
    )

    const configs = await loadPluginConfigs(tempDir)

    expect(configs.length).toBe(1)
    expect(configs[0].key).toBe('valid')
  })
})
