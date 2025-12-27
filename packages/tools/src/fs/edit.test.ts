/**
 * fs:edit tool tests
 *
 * Tests validate fuzzy matching strategies for string replacement
 */

import { describe, expect, test } from 'bun:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { editFile } from './edit'

describe('editFile - exact matching', () => {
  test('replaces exact match in file', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'Hello world\nThis is a test\nGoodbye world'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'This is a test',
      newString: 'This is modified',
    })

    expect(result.success).toBe(true)
    expect(result.replacements).toBe(1)

    const updated = await Bun.file(testFile).text()
    expect(updated).toBe('Hello world\nThis is modified\nGoodbye world')
  })

  test('replaces multiline exact match', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'function test() {\n  return 42;\n}'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'function test() {\n  return 42;\n}',
      newString: 'function test() {\n  return 100;\n}',
    })

    expect(result.success).toBe(true)
    expect(result.replacements).toBe(1)
    expect(result.strategy).toBe('exact')
  })

  test('returns error when oldString not found', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'Hello world'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'Not present',
      newString: 'Should not replace',
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('not found')

    const unchanged = await Bun.file(testFile).text()
    expect(unchanged).toBe(content)
  })

  test('returns error when multiple matches found without replaceAll', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'Hello world\nHello again\nHello there'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'Hello',
      newString: 'Hi',
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('multiple')
    expect(result.matchCount).toBe(3)
  })

  test('replaces all matches when replaceAll is true', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'Hello world\nHello again\nHello there'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'Hello',
      newString: 'Hi',
      replaceAll: true,
    })

    expect(result.success).toBe(true)
    expect(result.replacements).toBe(3)

    const updated = await Bun.file(testFile).text()
    expect(updated).toBe('Hi world\nHi again\nHi there')
  })
})

describe('editFile - line-trimmed matching', () => {
  test('matches content with different leading/trailing whitespace', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = '  function test() {\n    return 42;\n  }'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'function test() {\n  return 42;\n}',
      newString: 'function test() {\n  return 100;\n}',
    })

    expect(result.success).toBe(true)
    expect(result.strategy).toBe('line-trimmed')
    expect(result.replacements).toBe(1)

    const updated = await Bun.file(testFile).text()
    // Should preserve original indentation
    expect(updated).toBe('  function test() {\n    return 100;\n  }')
  })

  test('preserves mixed indentation styles', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = '\tfunction test() {\n\t\treturn 42;\n\t}'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'function test() {\n  return 42;\n}',
      newString: 'function test() {\n  return 100;\n}',
    })

    expect(result.success).toBe(true)
    expect(result.replacements).toBe(1)

    const updated = await Bun.file(testFile).text()
    // Should preserve original tab indentation
    expect(updated).toBe('\tfunction test() {\n\t\treturn 100;\n\t}')
  })
})

describe('editFile - block anchor matching', () => {
  test('matches block by first and last line', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'function test() {\n  const x = 42;\n  const y = 100;\n  return x + y;\n}'
    await Bun.write(testFile, content)

    // Search pattern has different middle content
    const result = await editFile({
      filePath: testFile,
      oldString: 'function test() {\n  // implementation\n}',
      newString: 'function test() {\n  return 500;\n}',
    })

    expect(result.success).toBe(true)
    expect(result.strategy).toBe('block-anchor')
    expect(result.replacements).toBe(1)

    const updated = await Bun.file(testFile).text()
    expect(updated).toBe('function test() {\n  return 500;\n}')
  })

  test('fails when multiple blocks have same anchors', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'function test() {\n  return 1;\n}\n\nfunction test() {\n  return 2;\n}'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'function test() {\n  // code\n}',
      newString: 'function test() {\n  return 3;\n}',
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('multiple')
  })

  test('requires at least 3 lines', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'function test() {\n}'
    await Bun.write(testFile, content)

    // Only 2 lines, should not trigger block anchor
    const result = await editFile({
      filePath: testFile,
      oldString: 'function test() {\n  // code\n}',
      newString: 'function test() {\n  return 1;\n}',
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('not found')
  })
})

describe('editFile - whitespace normalization', () => {
  test('matches content with extra internal spaces', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'const  x   =   42;'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'const x = 42;',
      newString: 'const y = 100;',
    })

    expect(result.success).toBe(true)
    expect(result.strategy).toBe('whitespace-normalized')
  })

  test('normalizes tabs to spaces', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'const\tx\t=\t42;'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'const x = 42;',
      newString: 'const y = 100;',
    })

    expect(result.success).toBe(true)
    expect(result.strategy).toBe('whitespace-normalized')
  })
})

describe('editFile - indentation flexibility', () => {
  test('matches code with different base indentation', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content =
      '      function test() {\n        if (true) {\n          return 42;\n        }\n      }'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'function test() {\n  if (true) {\n    return 42;\n  }\n}',
      newString: 'function test() {\n  if (true) {\n    return 100;\n  }\n}',
    })

    expect(result.success).toBe(true)
    expect(result.replacements).toBe(1)

    const updated = await Bun.file(testFile).text()
    // Should preserve original indentation level
    expect(updated).toBe(
      '      function test() {\n        if (true) {\n          return 100;\n        }\n      }'
    )
  })
})

describe('editFile - error handling', () => {
  test('returns error for non-existent file', async () => {
    const result = await editFile({
      filePath: '/nonexistent/file.txt',
      oldString: 'test',
      newString: 'modified',
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Failed to read')
  })

  test('validates required parameters', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    await Bun.write(testFile, 'content')

    // @ts-expect-error - testing invalid input
    const result = await editFile({
      filePath: testFile,
      // missing oldString
      newString: 'test',
    })

    expect(result.success).toBe(false)
    expect(result.error).toBeDefined()
  })

  test('handles oldString same as newString', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'Hello world'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'Hello',
      newString: 'Hello',
    })

    expect(result.success).toBe(true)
    expect(result.replacements).toBe(1)
  })
})

describe('editFile - edge cases', () => {
  test('handles special regex characters', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'const regex = /test.*pattern/;'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: 'const regex = /test.*pattern/;',
      newString: 'const regex = /new.*pattern/;',
    })

    expect(result.success).toBe(true)
    expect(result.replacements).toBe(1)
  })

  test('handles unicode characters', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    const content = 'Hello 世界 🌍'
    await Bun.write(testFile, content)

    const result = await editFile({
      filePath: testFile,
      oldString: '世界',
      newString: 'World',
    })

    expect(result.success).toBe(true)
    expect(result.replacements).toBe(1)

    const updated = await Bun.file(testFile).text()
    expect(updated).toBe('Hello World 🌍')
  })

  test('handles empty oldString gracefully', async () => {
    const testFile = join(tmpdir(), `test-${Date.now()}.txt`)
    await Bun.write(testFile, 'content')

    const result = await editFile({
      filePath: testFile,
      oldString: '',
      newString: 'test',
    })

    expect(result.success).toBe(false)
  })
})
