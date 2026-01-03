/**
 * Task Parser for Obsidian Markdown Files
 *
 * Implements extraction of tasks from Obsidian vault markdown files with support for:
 * - Standard markdown checkboxes
 * - Dataview inline fields
 * - Emoji shorthands for dates
 * - Tags and wiki links
 * - Task hierarchy based on indentation
 *
 * Design principles:
 * - Deep module: simple interface, complex implementation
 * - Error tolerance: gracefully handles malformed input
 * - Performance: line-by-line streaming for large files
 */

export type TaskStatus = 'pending' | 'completed' | 'cancelled' | 'custom'

export interface TaskSource {
  filePath: string
  line: number
  lineCount: number
  section: string | null
  blockId: string | null
  rawText: string
}

export interface TaskDates {
  created: Date | null
  due: Date | null
  start: Date | null
  scheduled: Date | null
  completion: Date | null
  modified: Date | null
}

export interface TaskMetadata {
  priority: 'low' | 'medium' | 'high' | 'urgent' | null
  tags: string[]
  links: string[]
  parentLine: number | null
  childLines: number[]
  indentLevel: number
}

export interface ObsidianMetadata {
  frontmatter: Record<string, unknown>
  fileTags: string[]
  fileCreated: Date
  fileModified: Date
  fileName: string
}

export interface Task {
  id: string
  title: string
  description: string | null
  status: TaskStatus
  source: TaskSource
  dates: TaskDates
  metadata: TaskMetadata
  obsidian: ObsidianMetadata
  customFields: Record<string, unknown>
}

export interface ParserConfig {
  includeCompleted?: boolean
  minIndentLevel?: number
  maxIndentLevel?: number
  parseHierarchy?: boolean
  extractCustomFields?: boolean
  timezone?: string
}

/**
 * Regex patterns for parsing task metadata
 */
const PATTERNS = {
  TASK_LINE: /^(\s*)- \[(.)\]\s*(.*)$/,
  INLINE_FIELD: /\[([^:\]]+)::\s*([^\]]+)\]/g,
  DUE_DATE: /🗓️(\d{4}-\d{2}-\d{2})/,
  COMPLETION_DATE: /✅(\d{4}-\d{2}-\d{2})/,
  CREATED_DATE: /➕(\d{4}-\d{2}-\d{2})/,
  START_DATE: /🛫(\d{4}-\d{2}-\d{2})/,
  SCHEDULED_DATE: /⏳(\d{4}-\d{2}-\d{2})/,
  TAG: /#([a-zA-Z0-9_/-]+)/g,
  WIKI_LINK: /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,
  HEADING: /^(#{1,6})\s+(.+)$/,
  BLOCK_ID: /\^([a-zA-Z0-9-]+)$/,
}

/**
 * Internal representation of a parsed task before hierarchy is built
 */
interface ParsedTaskLine {
  lineNumber: number
  indentLevel: number
  status: TaskStatus
  rawText: string
  cleanTitle: string
  description: string | null
  lineCount: number
  dates: TaskDates
  priority: TaskMetadata['priority']
  tags: string[]
  links: string[]
  blockId: string | null
  section: string | null
  customFields: Record<string, unknown>
}

/**
 * Deep module for parsing tasks from Obsidian markdown files
 */
export class MarkdownTaskParser {
  private config: Required<ParserConfig>

  constructor(config: ParserConfig = {}) {
    this.config = {
      includeCompleted: config.includeCompleted ?? true,
      minIndentLevel: config.minIndentLevel ?? 0,
      maxIndentLevel: config.maxIndentLevel ?? Number.POSITIVE_INFINITY,
      parseHierarchy: config.parseHierarchy ?? true,
      extractCustomFields: config.extractCustomFields ?? true,
      timezone: config.timezone ?? 'UTC',
    }
  }

  /**
   * Parse all tasks from a markdown file
   */
  parse(filePath: string, content: string, frontmatter: Record<string, unknown> = {}): Task[] {
    if (!content.trim()) {
      return []
    }

    const lines = content.split('\n')
    const parsedTasks: ParsedTaskLine[] = []
    let currentSection: string | null = null

    // First pass: parse task lines and their descriptions
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const lineNumber = i + 1

      // Check for section heading
      const headingMatch = line?.match(PATTERNS.HEADING)
      if (headingMatch) {
        currentSection = headingMatch[2]?.trim() ?? null
        continue
      }

      // Check for task line
      const taskMatch = line?.match(PATTERNS.TASK_LINE)
      if (!taskMatch) continue

      const [, indent, statusChar, taskText] = taskMatch
      const indentLevel = Math.floor((indent?.length ?? 0) / 2)

      // Apply indent level filters
      if (indentLevel < this.config.minIndentLevel || indentLevel > this.config.maxIndentLevel) {
        continue
      }

      const status = this.parseStatus(statusChar ?? ' ')

      // Apply completed filter
      if (!this.config.includeCompleted && status === 'completed') {
        continue
      }

      const parsed = this.parseTaskText(taskText ?? '')

      // Look ahead for description lines (indented continuation lines that aren't tasks)
      const { description, lineCount } = this.parseDescriptionLines(lines, i, indent ?? '')

      parsedTasks.push({
        lineNumber,
        indentLevel,
        status,
        rawText: line ?? '',
        cleanTitle: parsed.title,
        description,
        lineCount,
        dates: parsed.dates,
        priority: parsed.priority,
        tags: parsed.tags,
        links: parsed.links,
        blockId: parsed.blockId,
        section: currentSection,
        customFields: parsed.customFields,
      })
    }

    // Second pass: build hierarchy
    const hierarchy = this.config.parseHierarchy
      ? this.buildHierarchy(parsedTasks)
      : new Map(parsedTasks.map((t) => [t.lineNumber, { parent: null, children: [] }]))

    // Third pass: convert to Task objects
    const fileName = this.extractFileName(filePath)
    const now = new Date()

    return parsedTasks.map((parsed) => {
      const hier = hierarchy.get(parsed.lineNumber) ?? {
        parent: null,
        children: [],
      }

      return {
        id: `${filePath}:${parsed.lineNumber}`,
        title: parsed.cleanTitle,
        description: parsed.description,
        status: parsed.status,
        source: {
          filePath,
          line: parsed.lineNumber,
          lineCount: parsed.lineCount,
          section: parsed.section,
          blockId: parsed.blockId,
          rawText: parsed.rawText,
        },
        dates: parsed.dates,
        metadata: {
          priority: parsed.priority,
          tags: parsed.tags,
          links: parsed.links,
          parentLine: hier.parent,
          childLines: hier.children,
          indentLevel: parsed.indentLevel,
        },
        obsidian: {
          frontmatter,
          fileTags: [],
          fileCreated: now,
          fileModified: now,
          fileName,
        },
        customFields: parsed.customFields,
      }
    })
  }

  /**
   * Parse status character into TaskStatus
   */
  private parseStatus(char: string): TaskStatus {
    if (char === ' ') return 'pending'
    if (char === 'x' || char === 'X') return 'completed'
    if (char === '-') return 'cancelled'
    return 'custom'
  }

  /**
   * Parse continuation lines after a task as description.
   * Description lines are indented lines that follow a task and are not themselves tasks or headings.
   */
  private parseDescriptionLines(
    lines: string[],
    taskIndex: number,
    taskIndent: string
  ): { description: string | null; lineCount: number } {
    const descriptionLines: string[] = []
    let lineCount = 1 // Start with 1 for the task line itself

    // Look at lines after the task
    for (let j = taskIndex + 1; j < lines.length; j++) {
      const nextLine = lines[j]
      if (nextLine === undefined) break

      // Stop at headings
      if (PATTERNS.HEADING.test(nextLine)) {
        break
      }

      // Stop at task lines (they're either subtasks or sibling tasks)
      if (PATTERNS.TASK_LINE.test(nextLine)) {
        break
      }

      // Check if line is indented (continuation of task)
      // Description lines should be indented more than the task, typically with a tab or spaces
      const lineIndentMatch = nextLine.match(/^(\s*)/)
      const lineIndent = lineIndentMatch?.[1] ?? ''

      // Line must be indented more than the task line to be a description
      // For a task with indent "", description needs at least one level of indent (tab or spaces)
      // For a task with indent "\t", description needs more indent than "\t"
      if (lineIndent.length <= taskIndent.length) {
        // Not indented enough - this is a sibling or less indented content
        break
      }

      // Empty lines within description are okay, but trim them from start/end later
      if (nextLine.trim() === '') {
        // Skip empty lines but count them
        lineCount++
        continue
      }

      // This is a description line - add trimmed content
      descriptionLines.push(nextLine.trim())
      lineCount++
    }

    const description = descriptionLines.length > 0 ? descriptionLines.join('\n') : null
    return { description, lineCount }
  }

  /**
   * Parse task text, extracting metadata and cleaning title
   */
  private parseTaskText(text: string): {
    title: string
    dates: TaskDates
    priority: TaskMetadata['priority']
    tags: string[]
    links: string[]
    blockId: string | null
    customFields: Record<string, unknown>
  } {
    let workingText = text
    const dates: TaskDates = {
      created: null,
      due: null,
      start: null,
      scheduled: null,
      completion: null,
      modified: null,
    }
    let priority: TaskMetadata['priority'] = null
    const customFields: Record<string, unknown> = {}

    // Extract block ID (must be at end)
    let blockId: string | null = null
    const blockMatch = workingText.match(PATTERNS.BLOCK_ID)
    if (blockMatch) {
      blockId = blockMatch[1]
      workingText = workingText.replace(PATTERNS.BLOCK_ID, '').trim()
    }

    // Extract emoji dates (remove from title)
    const dueMatch = workingText.match(PATTERNS.DUE_DATE)
    if (dueMatch) {
      dates.due = this.parseDate(dueMatch[1])
      workingText = workingText.replace(PATTERNS.DUE_DATE, '').trim()
    }

    const completionMatch = workingText.match(PATTERNS.COMPLETION_DATE)
    if (completionMatch) {
      dates.completion = this.parseDate(completionMatch[1])
      workingText = workingText.replace(PATTERNS.COMPLETION_DATE, '').trim()
    }

    const createdMatch = workingText.match(PATTERNS.CREATED_DATE)
    if (createdMatch) {
      dates.created = this.parseDate(createdMatch[1])
      workingText = workingText.replace(PATTERNS.CREATED_DATE, '').trim()
    }

    const startMatch = workingText.match(PATTERNS.START_DATE)
    if (startMatch) {
      dates.start = this.parseDate(startMatch[1])
      workingText = workingText.replace(PATTERNS.START_DATE, '').trim()
    }

    const scheduledMatch = workingText.match(PATTERNS.SCHEDULED_DATE)
    if (scheduledMatch) {
      dates.scheduled = this.parseDate(scheduledMatch[1])
      workingText = workingText.replace(PATTERNS.SCHEDULED_DATE, '').trim()
    }

    // Extract inline fields (remove from title)
    if (this.config.extractCustomFields) {
      const fieldMatches = [...workingText.matchAll(PATTERNS.INLINE_FIELD)]
      for (const match of fieldMatches) {
        const key = match[1].trim()
        const value = match[2].trim()

        // Handle special fields
        if (key === 'priority') {
          priority = this.parsePriority(value)
          customFields[key] = value
        } else if (key === 'due' && !dates.due) {
          dates.due = this.parseDate(value)
          customFields[key] = value
        } else if (key === 'created' && !dates.created) {
          dates.created = this.parseDate(value)
          customFields[key] = value
        } else if (key === 'start' && !dates.start) {
          dates.start = this.parseDate(value)
          customFields[key] = value
        } else if (key === 'scheduled' && !dates.scheduled) {
          dates.scheduled = this.parseDate(value)
          customFields[key] = value
        } else if (key === 'completion' && !dates.completion) {
          dates.completion = this.parseDate(value)
          customFields[key] = value
        } else {
          customFields[key] = value
        }
      }

      // Remove inline fields from title
      workingText = workingText.replace(PATTERNS.INLINE_FIELD, '').trim()
    }

    // Extract tags (keep in title)
    const tags: string[] = []
    const tagMatches = [...text.matchAll(PATTERNS.TAG)]
    for (const match of tagMatches) {
      tags.push(match[1])
    }

    // Extract wiki links (keep in title)
    const links: string[] = []
    const linkMatches = [...text.matchAll(PATTERNS.WIKI_LINK)]
    for (const match of linkMatches) {
      links.push(match[1])
    }

    // Normalize whitespace in title
    const normalizedTitle = workingText.replace(/\s+/g, ' ').trim()

    return {
      title: normalizedTitle,
      dates,
      priority,
      tags,
      links,
      blockId,
      customFields,
    }
  }

  /**
   * Parse date string into Date object
   */
  private parseDate(dateStr: string): Date | null {
    try {
      const date = new Date(dateStr)
      // Check if date is valid
      if (Number.isNaN(date.getTime())) {
        return null
      }
      return date
    } catch {
      return null
    }
  }

  /**
   * Parse priority string into priority level
   */
  private parsePriority(value: string): TaskMetadata['priority'] {
    const normalized = value.toLowerCase().trim()
    if (normalized === 'low') return 'low'
    if (normalized === 'medium') return 'medium'
    if (normalized === 'high') return 'high'
    if (normalized === 'urgent') return 'urgent'
    return null
  }

  /**
   * Build parent-child hierarchy from indentation
   */
  private buildHierarchy(
    tasks: ParsedTaskLine[]
  ): Map<number, { parent: number | null; children: number[] }> {
    const hierarchy = new Map<number, { parent: number | null; children: number[] }>()
    const stack: { line: number; level: number }[] = []

    for (const task of tasks) {
      // Pop stack until we find the parent level
      while (stack.length > 0 && stack[stack.length - 1].level >= task.indentLevel) {
        stack.pop()
      }

      const parentLine = stack.length > 0 ? stack[stack.length - 1].line : null

      hierarchy.set(task.lineNumber, {
        parent: parentLine,
        children: [],
      })

      // Update parent's children list
      if (parentLine !== null) {
        const parentHier = hierarchy.get(parentLine)
        if (parentHier) {
          parentHier.children.push(task.lineNumber)
        }
      }

      // Push current task onto stack
      stack.push({ line: task.lineNumber, level: task.indentLevel })
    }

    return hierarchy
  }

  /**
   * Extract file name from file path
   */
  private extractFileName(filePath: string): string {
    const parts = filePath.split('/')
    const fileName = parts[parts.length - 1]
    return fileName.replace(/\.md$/, '')
  }
}
