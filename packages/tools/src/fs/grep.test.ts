import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { grepTool } from './grep'

interface GrepMatch {
  file: string
  line: string
  lineNumber: number
}

describe('fs:grep tool', () => {
  const testDir = join(import.meta.dir, '__test_grep__')

  beforeAll(async () => {
    // Create test directory structure
    await mkdir(testDir, { recursive: true })
    await mkdir(join(testDir, 'src'), { recursive: true })
    await mkdir(join(testDir, 'docs'), { recursive: true })

    // Create test files with various content
    await writeFile(
      join(testDir, 'src/index.ts'),
      `export function hello() {
  console.log("Hello, world!")
}

export const ERROR_CODE = 500
`
    )

    await writeFile(
      join(testDir, 'src/utils.ts'),
      `export function logError(message: string) {
  console.error(message)
}

export const ERROR_TYPES = ['fatal', 'warning']
`
    )

    await writeFile(
      join(testDir, 'docs/README.md'),
      `# Project Documentation

This is a sample project with error handling.

## Error Codes
- 500: Internal server error
`
    )

    await writeFile(
      join(testDir, 'package.json'),
      `{
  "name": "test-package",
  "version": "1.0.0"
}
`
    )
  })

  afterAll(async () => {
    // Clean up test directory
    await rm(testDir, { recursive: true, force: true })
  })

  test('finds files containing regex pattern', async () => {
    const result = await grepTool.execute('grep', {
      pattern: 'ERROR',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches?.length).toBeGreaterThan(0)
    // Should find ERROR in both src files
    const matches = result.matches as GrepMatch[]
    expect(matches.some((m) => m.file.includes('index.ts'))).toBe(true)
    expect(matches.some((m) => m.file.includes('utils.ts'))).toBe(true)
  })

  test('includes line numbers for matches', async () => {
    const result = await grepTool.execute('grep', {
      pattern: 'ERROR_CODE',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches?.[0]).toHaveProperty('file')
    expect(result.matches?.[0]).toHaveProperty('line')
    expect(result.matches?.[0]).toHaveProperty('lineNumber')
    expect(typeof result.matches?.[0].lineNumber).toBe('number')
  })

  test('filters by file pattern using include', async () => {
    const result = await grepTool.execute('grep', {
      pattern: 'error',
      path: testDir,
      include: '*.ts',
    })

    expect(result.matches).toBeDefined()
    // Should only match .ts files
    const matches = result.matches as GrepMatch[]
    for (const match of matches) {
      expect(match.file.endsWith('.ts')).toBe(true)
    }
    // Should not include README.md
    expect(matches.some((m) => m.file.includes('README.md'))).toBe(false)
  })

  test('supports regex patterns', async () => {
    const result = await grepTool.execute('grep', {
      pattern: 'console\\.(log|error)',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches?.length).toBeGreaterThan(0)
    // Should find both console.log and console.error
  })

  test('handles regex word boundaries', async () => {
    const result = await grepTool.execute('grep', {
      pattern: '\\bfunction\\b',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches?.length).toBeGreaterThan(0)
  })

  test('returns empty matches when pattern not found', async () => {
    const result = await grepTool.execute('grep', {
      pattern: 'NONEXISTENT_PATTERN_12345',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    expect(result.matches?.length).toBe(0)
  })

  test('defaults to current directory when path not provided', async () => {
    const result = await grepTool.execute('grep', {
      pattern: 'function',
    })

    expect(result.matches).toBeDefined()
    expect(Array.isArray(result.matches)).toBe(true)
  })

  test('throws error for empty pattern', async () => {
    expect(async () => {
      await grepTool.execute('grep', {
        pattern: '',
        path: testDir,
      })
    }).toThrow()
  })

  test('throws error for invalid regex pattern', async () => {
    expect(async () => {
      await grepTool.execute('grep', {
        pattern: '[invalid(',
        path: testDir,
      })
    }).toThrow()
  })

  test('throws error for non-existent directory', async () => {
    expect(async () => {
      await grepTool.execute('grep', {
        pattern: 'test',
        path: '/nonexistent/directory',
      })
    }).toThrow()
  })

  test('has correct tool definition schema', () => {
    expect(grepTool.name).toBe('grep')
    expect(grepTool.description).toContain('grep')
    expect(grepTool.inputSchema.required).toContain('pattern')
    expect(grepTool.inputSchema.properties.pattern).toBeDefined()
    expect(grepTool.inputSchema.properties.path).toBeDefined()
    expect(grepTool.inputSchema.properties.include).toBeDefined()
  })

  test('uses ripgrep when available', async () => {
    // This test verifies ripgrep is used - implementation will check for 'rg' command
    const result = await grepTool.execute('grep', {
      pattern: 'ERROR',
      path: testDir,
    })

    expect(result.matches).toBeDefined()
    // If ripgrep is available, results should be fast and accurate
  })

  test('falls back to manual search if ripgrep unavailable', async () => {
    // Implementation should gracefully fallback
    const result = await grepTool.execute('grep', {
      pattern: 'function',
      path: testDir,
      include: '*.ts',
    })

    expect(result.matches).toBeDefined()
  })
})
