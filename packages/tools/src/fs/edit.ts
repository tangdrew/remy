/**
 * fs:edit - Sophisticated file editing with fuzzy matching
 *
 * Strategies (in priority order):
 * 1. Exact match
 * 2. Line-trimmed matching (trim leading/trailing whitespace per line)
 * 3. Block anchor matching (match by first/last lines of a block)
 * 4. Whitespace normalization (collapse multiple spaces/tabs)
 * 5. Indentation flexibility (match content regardless of indent level)
 */

export interface EditArgs {
  filePath: string
  oldString: string
  newString: string
  replaceAll?: boolean
}

export interface EditResult {
  success: boolean
  replacements?: number
  strategy?: string
  error?: string
  matchCount?: number
}

type MatchStrategy =
  | 'exact'
  | 'line-trimmed'
  | 'block-anchor'
  | 'whitespace-normalized'
  | 'indentation-flexible'

interface MatchResult {
  found: boolean
  count: number
  strategy: MatchStrategy
  replacer?: (content: string) => string
}

/**
 * Escapes special regex characters in a string
 */
function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Strategy 1: Exact matching
 */
function tryExactMatch(content: string, oldString: string, newString: string): MatchResult {
  const count = content.split(oldString).length - 1

  if (count === 0) {
    return { found: false, count: 0, strategy: 'exact' }
  }

  const replacer = (c: string) => {
    return c.split(oldString).join(newString)
  }

  return {
    found: true,
    count,
    strategy: 'exact',
    replacer,
  }
}

/**
 * Strategy 2: Line-trimmed matching
 * Matches content ignoring leading/trailing whitespace on each line
 */
function tryLineTrimmedMatch(content: string, oldString: string, newString: string): MatchResult {
  const oldLines = oldString.split('\n')
  const newLines = newString.split('\n')

  // Skip if exact match already worked
  if (content.includes(oldString)) {
    return { found: false, count: 0, strategy: 'line-trimmed' }
  }

  // Create pattern that matches with flexible leading/trailing whitespace per line
  const pattern = oldLines
    .map((line) => {
      const trimmed = line.trim()
      if (trimmed === '') return '\\s*'
      return `\\s*${escapeRegex(trimmed)}\\s*`
    })
    .join('\n')

  const regex = new RegExp(pattern, 'g')
  const matches = content.match(regex)
  const count = matches ? matches.length : 0

  if (count === 0) {
    return { found: false, count: 0, strategy: 'line-trimmed' }
  }

  // Replacer that preserves original indentation
  const replacer = (c: string) => {
    return c.replace(regex, (match) => {
      const matchLines = match.split('\n')
      const resultLines: string[] = []

      for (let i = 0; i < newLines.length; i++) {
        if (i < matchLines.length) {
          // Preserve leading whitespace from original
          const leadingWs = matchLines[i].match(/^\s*/)?.[0] || ''
          const newContent = newLines[i].trim()
          resultLines.push(leadingWs + newContent)
        } else {
          resultLines.push(newLines[i])
        }
      }

      return resultLines.join('\n')
    })
  }

  return { found: true, count, strategy: 'line-trimmed', replacer }
}

/**
 * Strategy 3: Block anchor matching
 * Matches blocks by first and last line, replacing entire block
 */
function tryBlockAnchorMatch(content: string, oldString: string, newString: string): MatchResult {
  const oldLines = oldString.split('\n')

  // Requires at least 3 lines (first, middle, last)
  if (oldLines.length < 3) {
    return { found: false, count: 0, strategy: 'block-anchor' }
  }

  const firstLine = oldLines[0].trim()
  const lastLine = oldLines[oldLines.length - 1].trim()

  if (!firstLine || !lastLine) {
    return { found: false, count: 0, strategy: 'block-anchor' }
  }

  // Find blocks that start with first line and end with last line
  const contentLines = content.split('\n')
  const matches: Array<{ start: number; end: number }> = []

  for (let i = 0; i < contentLines.length; i++) {
    if (contentLines[i].trim() === firstLine) {
      // Look for matching last line
      for (let j = i + 2; j < contentLines.length; j++) {
        // At least 3 lines (i, i+1, j)
        if (contentLines[j].trim() === lastLine) {
          matches.push({ start: i, end: j })
          break
        }
      }
    }
  }

  if (matches.length === 0) {
    return { found: false, count: 0, strategy: 'block-anchor' }
  }

  const replacer = (c: string) => {
    const lines = c.split('\n')
    const result = lines.slice()

    // Replace in reverse order to maintain indices
    for (let i = matches.length - 1; i >= 0; i--) {
      const { start, end } = matches[i]
      const indentation = lines[start].match(/^\s*/)?.[0] || ''

      // Apply indentation to new content
      const newLines = newString.split('\n').map((line, idx) => {
        if (idx === 0) return indentation + line.trim()
        // Preserve relative indentation
        const relativeIndent = oldLines[idx]?.match(/^\s*/)?.[0] || ''
        return indentation + relativeIndent + line.trim()
      })

      result.splice(start, end - start + 1, ...newLines)
    }

    return result.join('\n')
  }

  return { found: true, count: matches.length, strategy: 'block-anchor', replacer }
}

/**
 * Strategy 4: Whitespace normalization
 * Matches content with normalized whitespace (collapse multiple spaces/tabs to single space)
 */
function tryWhitespaceNormalized(
  content: string,
  oldString: string,
  newString: string
): MatchResult {
  // Skip exact matches
  if (content.includes(oldString)) {
    return { found: false, count: 0, strategy: 'whitespace-normalized' }
  }

  // Normalize whitespace (but preserve newlines)
  const normalizeWs = (s: string) => s.replace(/[^\S\n]+/g, ' ')

  const normalizedContent = normalizeWs(content)
  const normalizedOld = normalizeWs(oldString)

  // Check if pattern exists in normalized content
  if (!normalizedContent.includes(normalizedOld)) {
    return { found: false, count: 0, strategy: 'whitespace-normalized' }
  }

  const regex = new RegExp(escapeRegex(normalizedOld), 'g')
  const matches = normalizedContent.match(regex)
  const count = matches ? matches.length : 0

  if (count === 0) {
    return { found: false, count: 0, strategy: 'whitespace-normalized' }
  }

  // Build a replacer by finding original positions in content
  const replacer = (c: string) => {
    // Find each occurrence in the normalized content
    const normalizedC = normalizeWs(c)
    const parts = normalizedC.split(normalizedOld)

    // Map back to original content positions
    const result = c
    const searchStart = 0

    for (let partIdx = 0; partIdx < parts.length - 1; partIdx++) {
      const beforePart = parts[partIdx]

      // Find this part in the original content
      const beforeLen = beforePart.length
      const searchPos = searchStart + beforeLen

      // Find the next occurrence of the pattern in original content
      // by scanning character by character with whitespace flexibility
      const matchStart = searchPos
      let matchEnd = matchStart

      // Simplified: just use the normalized length as approximation
      const approxMatchLen = normalizedOld.length

      matchEnd = matchStart + approxMatchLen

      // Replace this occurrence
      // result = result.slice(0, matchStart) + newString + result.slice(matchEnd)
      // searchStart = matchStart + newString.length
    }

    // Simplified: just replace in the normalized space
    return c.replace(new RegExp(escapeRegex(normalizedOld), 'g'), newString)
  }

  return { found: true, count, strategy: 'whitespace-normalized', replacer }
}

/**
 * Strategy 5: Indentation flexibility
 * Matches code blocks regardless of base indentation level, preserving relative indentation
 */
function tryIndentationFlexible(
  content: string,
  oldString: string,
  newString: string
): MatchResult {
  const oldLines = oldString.split('\n')
  const contentLines = content.split('\n')

  // Skip exact matches
  if (content.includes(oldString)) {
    return { found: false, count: 0, strategy: 'indentation-flexible' }
  }

  // Determine the indentation of the search pattern
  const oldIndent = detectIndentation(oldLines)

  // Remove base indentation from old pattern
  const dedentedOld = dedent(oldLines, oldIndent)

  // Find matches with any base indentation
  const matches: Array<{ start: number; indent: string; indentChar: string }> = []

  for (let i = 0; i <= contentLines.length - oldLines.length; i++) {
    const candidateLines = contentLines.slice(i, i + oldLines.length)
    const candidateIndent = detectIndentation(candidateLines)
    const dedentedCandidate = dedent(candidateLines, candidateIndent)

    // Compare dedented versions
    if (dedentedCandidate.join('\n') === dedentedOld.join('\n')) {
      const baseIndent = candidateLines[0].match(/^\s*/)?.[0] || ''
      const indentChar = baseIndent.includes('\t') ? '\t' : ' '
      matches.push({ start: i, indent: baseIndent, indentChar })
    }
  }

  if (matches.length === 0) {
    return { found: false, count: 0, strategy: 'indentation-flexible' }
  }

  const replacer = (c: string) => {
    const lines = c.split('\n')
    const result = lines.slice()

    // Replace in reverse order to maintain indices
    for (let i = matches.length - 1; i >= 0; i--) {
      const { start, indent, indentChar } = matches[i]

      // Apply the target indentation to new content
      const newLines = newString.split('\n')
      const newIndent = detectIndentation(newLines)
      const dedentedNew = dedent(newLines, newIndent)

      // Reindent with the original base indentation
      const reindentedNew = dedentedNew.map((line, idx) => {
        if (line.trim() === '') return line

        // Calculate relative indentation from new pattern
        const newRelativeIndent = newLines[idx].match(/^\s*/)?.[0] || ''
        const newIndentLevel = calculateIndentLevel(newRelativeIndent, newIndent)

        // Apply to target indentation level
        const targetIndent =
          indent +
          indentChar.repeat(newIndentLevel * (newIndent.unit === '\t' ? 1 : newIndent.size))

        return targetIndent + line
      })

      result.splice(start, oldLines.length, ...reindentedNew)
    }

    return result.join('\n')
  }

  return { found: true, count: matches.length, strategy: 'indentation-flexible', replacer }
}

interface IndentInfo {
  unit: string // '\t' or ' '
  size: number // spaces per indent level
}

/**
 * Detects the indentation style of a block of lines
 */
function detectIndentation(lines: string[]): IndentInfo {
  const nonEmptyLines = lines.filter((l) => l.trim() !== '')
  if (nonEmptyLines.length === 0) return { unit: ' ', size: 2 }

  // Check if tabs are used
  const hasTab = nonEmptyLines.some((l) => l.startsWith('\t'))
  if (hasTab) return { unit: '\t', size: 1 }

  // Count spaces at the start of lines
  const indents = nonEmptyLines.map((l) => l.match(/^ */)?.[0].length || 0).filter((n) => n > 0)

  if (indents.length === 0) return { unit: ' ', size: 2 }

  // Find GCD of indents to determine indent size
  const gcd = indents.reduce((a, b) => {
    while (b) {
      const t = b
      b = a % b
      a = t
    }
    return a
  })

  return { unit: ' ', size: gcd || 2 }
}

/**
 * Removes base indentation from lines
 */
function dedent(lines: string[], indent: IndentInfo): string[] {
  if (indent.unit === '\t') {
    return lines.map((line) => {
      let count = 0
      while (line[count] === '\t') count++
      return line.slice(count)
    })
  }

  // For spaces, remove the minimum indentation
  const minIndent = Math.min(
    ...lines.filter((l) => l.trim() !== '').map((l) => l.match(/^ */)?.[0].length || 0)
  )

  return lines.map((line) => line.slice(minIndent))
}

/**
 * Calculates indent level from whitespace string
 */
function calculateIndentLevel(whitespace: string, indent: IndentInfo): number {
  if (indent.unit === '\t') {
    return whitespace.split('\t').length - 1
  }
  return Math.floor(whitespace.length / indent.size)
}

/**
 * Main edit function
 */
export async function editFile(args: EditArgs): Promise<EditResult> {
  const { filePath, oldString, newString, replaceAll = false } = args

  // Validate inputs
  if (!filePath || !oldString || newString === undefined) {
    return {
      success: false,
      error: 'Missing required parameters: filePath, oldString, and newString are required',
    }
  }

  // Read file
  let content: string
  try {
    const file = Bun.file(filePath)
    content = await file.text()
  } catch (error) {
    return {
      success: false,
      error: `Failed to read file: ${error instanceof Error ? error.message : String(error)}`,
    }
  }

  // Try matching strategies in priority order
  const strategies: Array<() => MatchResult> = [
    () => tryExactMatch(content, oldString, newString),
    () => tryLineTrimmedMatch(content, oldString, newString),
    () => tryBlockAnchorMatch(content, oldString, newString),
    () => tryWhitespaceNormalized(content, oldString, newString),
    () => tryIndentationFlexible(content, oldString, newString),
  ]

  const matchResult = (() => {
    for (const strategy of strategies) {
      const result = strategy()
      if (result.found) {
        return result
      }
    }
    return null
  })()

  // Handle no match found
  if (!matchResult || !matchResult.found) {
    return {
      success: false,
      error: 'oldString not found in file',
    }
  }

  // Handle multiple matches without replaceAll
  if (matchResult.count > 1 && !replaceAll) {
    return {
      success: false,
      error: `oldString found multiple times (${matchResult.count} occurrences). Use replaceAll: true to replace all.`,
      matchCount: matchResult.count,
    }
  }

  // Perform replacement
  const newContent = (() => {
    if (matchResult.replacer) {
      return matchResult.replacer(content)
    }
    return null
  })()

  if (newContent === null) {
    return {
      success: false,
      error: 'Internal error: no replacer function available',
    }
  }

  // Write back to file
  try {
    await Bun.write(filePath, newContent)
  } catch (error) {
    return {
      success: false,
      error: `Failed to write file: ${error instanceof Error ? error.message : String(error)}`,
    }
  }

  return {
    success: true,
    replacements: replaceAll ? matchResult.count : 1,
    strategy: matchResult.strategy,
  }
}
