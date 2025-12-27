import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { globTool } from './glob'

describe('fs:glob tool', () => {
  const testDir = join(import.meta.dir, '__test_glob__')

  beforeAll(async () => {
    // Create test directory structure
    await mkdir(testDir, { recursive: true })
    await mkdir(join(testDir, 'src'), { recursive: true })
    await mkdir(join(testDir, 'dist'), { recursive: true })
    await mkdir(join(testDir, 'node_modules'), { recursive: true })

    // Create test files with different timestamps
    await writeFile(join(testDir, 'README.md'), '# Test')
    await new Promise((resolve) => setTimeout(resolve, 10))

    await writeFile(join(testDir, 'src/index.ts'), 'export default {}')
    await new Promise((resolve) => setTimeout(resolve, 10))

    await writeFile(join(testDir, 'src/utils.ts'), 'export const util = 1')
    await new Promise((resolve) => setTimeout(resolve, 10))

    await writeFile(join(testDir, 'dist/index.js'), 'module.exports = {}')
    await new Promise((resolve) => setTimeout(resolve, 10))

    await mkdir(join(testDir, 'node_modules/pkg'), { recursive: true })
    await writeFile(join(testDir, 'node_modules/pkg/index.js'), 'test')
    await new Promise((resolve) => setTimeout(resolve, 10))

    // Create .gitignore
    await writeFile(join(testDir, '.gitignore'), 'node_modules/\ndist/')
  })

  afterAll(async () => {
    // Clean up test directory
    await rm(testDir, { recursive: true, force: true })
  })

  test('finds files matching simple glob pattern', async () => {
    const result = await globTool.execute('glob', {
      pattern: '*.md',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches).toContain('README.md')
  })

  test('finds files matching recursive pattern', async () => {
    const result = await globTool.execute('glob', {
      pattern: '**/*.ts',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches?.length).toBeGreaterThan(0)
    expect(result.matches?.some((f: string) => f.includes('index.ts'))).toBe(true)
    expect(result.matches?.some((f: string) => f.includes('utils.ts'))).toBe(true)
  })

  test('respects .gitignore by default', async () => {
    const result = await globTool.execute('glob', {
      pattern: '**/*.js',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    // Should not include node_modules or dist
    expect(result.matches?.some((f: string) => f.includes('node_modules'))).toBe(false)
    expect(result.matches?.some((f: string) => f.includes('dist'))).toBe(false)
  })

  test('sorts results by modification time (most recent first)', async () => {
    const result = await globTool.execute('glob', {
      pattern: 'src/*.ts',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches?.length).toBe(2)
    // utils.ts was created after index.ts, so it should come first
    expect(result.matches?.[0]).toContain('utils.ts')
    expect(result.matches?.[1]).toContain('index.ts')
  })

  test('returns relative paths from search directory', async () => {
    const result = await globTool.execute('glob', {
      pattern: '**/*.ts',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    // Paths should be relative to testDir
    result.matches?.forEach((path: string) => {
      expect(path.startsWith('/')).toBe(false)
      expect(path.startsWith(testDir)).toBe(false)
    })
  })

  test('defaults to current directory when path not provided', async () => {
    const result = await globTool.execute('glob', {
      pattern: '*.json',
    })

    expect(result.matches).toBeDefined()
    expect(Array.isArray(result.matches)).toBe(true)
  })

  test('handles no matches gracefully', async () => {
    const result = await globTool.execute('glob', {
      pattern: '*.nonexistent',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches?.length).toBe(0)
  })

  test('throws error for invalid pattern', async () => {
    expect(async () => {
      await globTool.execute('glob', {
        pattern: '',
        path: testDir,
      })
    }).toThrow()
  })

  test('throws error for non-existent directory', async () => {
    expect(async () => {
      await globTool.execute('glob', {
        pattern: '*.ts',
        path: '/nonexistent/directory',
      })
    }).toThrow()
  })

  test('has correct tool definition schema', () => {
    expect(globTool.name).toBe('glob')
    expect(globTool.description).toContain('glob')
    expect(globTool.inputSchema.required).toContain('pattern')
    expect(globTool.inputSchema.properties.pattern).toBeDefined()
    expect(globTool.inputSchema.properties.path).toBeDefined()
  })
})
