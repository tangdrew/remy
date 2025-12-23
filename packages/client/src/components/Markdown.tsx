/**
 * Markdown Component
 *
 * Renders markdown content with proper text wrapping and formatting.
 * Uses a simple approach: render as plain text with minimal formatting
 * to avoid OpenTUI rendering issues.
 */

import { TextAttributes } from '@opentui/core'
import { useTheme } from '../theme'

export interface MarkdownProps {
  content: string
  /** Maximum width for text wrapping (0 = no wrap) */
  maxWidth?: number
}

/**
 * Word wrap text to fit within maxWidth
 */
function wordWrap(text: string, maxWidth: number): string[] {
  if (maxWidth <= 0) return [text]

  const lines: string[] = []
  const paragraphs = text.split('\n')

  for (const paragraph of paragraphs) {
    if (paragraph.trim() === '') {
      lines.push('')
      continue
    }

    const words = paragraph.split(/\s+/)
    let currentLine = ''

    for (const word of words) {
      if (currentLine.length === 0) {
        currentLine = word
      } else if (currentLine.length + 1 + word.length <= maxWidth) {
        currentLine += ` ${word}`
      } else {
        lines.push(currentLine)
        currentLine = word
      }
    }

    if (currentLine.length > 0) {
      lines.push(currentLine)
    }
  }

  return lines
}

/**
 * Parse and render markdown content
 *
 * Handles:
 * - Code blocks (```lang ... ```)
 * - Headers (# ## ###)
 * - Lists (- item)
 * - Bold (**text**)
 * - Inline code (`code`)
 * - Regular paragraphs with word wrapping
 */
export function Markdown({ content, maxWidth = 80 }: MarkdownProps) {
  const { theme } = useTheme()

  if (!content || content.trim() === '') {
    return null
  }

  const elements: React.ReactNode[] = []
  const lines = content.split('\n')
  let i = 0
  let elementKey = 0

  while (i < lines.length) {
    const line = lines[i] ?? ''

    // Code block
    if (line.startsWith('```')) {
      const language = line.slice(3).trim() || 'text'
      const codeLines: string[] = []
      i++

      while (i < lines.length) {
        const codeLine = lines[i] ?? ''
        if (codeLine.startsWith('```')) {
          i++
          break
        }
        codeLines.push(codeLine)
        i++
      }

      elements.push(
        <box key={elementKey++} flexDirection="column" marginTop={1} marginBottom={1}>
          <text fg={theme.colors.muted} attributes={TextAttributes.DIM}>
            {'─'.repeat(3)} {language} {'─'.repeat(Math.max(0, maxWidth - language.length - 6))}
          </text>
          <box
            borderStyle="single"
            borderColor={theme.colors.border}
            paddingLeft={1}
            paddingRight={1}
          >
            <box flexDirection="column">
              {codeLines.map((codeLine, j) => (
                <text key={j} fg={theme.colors.syntax.string}>
                  {codeLine}
                </text>
              ))}
            </box>
          </box>
        </box>
      )
      continue
    }

    // Header
    const headerMatch = line.match(/^(#{1,6})\s+(.*)$/)
    if (headerMatch) {
      const _level = headerMatch[1]?.length ?? 1
      const headerText = headerMatch[2] ?? ''
      elements.push(
        <box key={elementKey++} marginTop={1} marginBottom={1}>
          <text fg={theme.colors.primary} attributes={TextAttributes.BOLD}>
            {headerText}
          </text>
        </box>
      )
      i++
      continue
    }

    // List item
    const listMatch = line.match(/^(\s*)[-*]\s+(.*)$/)
    if (listMatch) {
      const indent = listMatch[1]?.length ?? 0
      const itemText = listMatch[2] ?? ''
      const wrappedLines = wordWrap(itemText, maxWidth - indent - 4)

      elements.push(
        <box key={elementKey++} flexDirection="column" marginLeft={indent}>
          {wrappedLines.map((wrappedLine, j) => (
            <text key={j}>
              {j === 0 ? '  • ' : '    '}
              {formatInlineText(wrappedLine, theme)}
            </text>
          ))}
        </box>
      )
      i++
      continue
    }

    // Empty line - add spacing
    if (line.trim() === '') {
      elements.push(<box key={elementKey++} height={1} />)
      i++
      continue
    }

    // Regular paragraph - collect consecutive non-special lines
    const paragraphLines: string[] = [line]
    i++

    while (i < lines.length) {
      const nextLine = lines[i] ?? ''
      // Stop if we hit a special line
      if (
        nextLine.trim() === '' ||
        nextLine.startsWith('```') ||
        nextLine.match(/^#{1,6}\s/) ||
        nextLine.match(/^[-*]\s/)
      ) {
        break
      }
      paragraphLines.push(nextLine)
      i++
    }

    const paragraphText = paragraphLines.join(' ')
    const wrappedLines = wordWrap(paragraphText, maxWidth)

    elements.push(
      <box key={elementKey++} flexDirection="column" marginBottom={1}>
        {wrappedLines.map((wrappedLine, j) => (
          <text key={j}>{formatInlineText(wrappedLine, theme)}</text>
        ))}
      </box>
    )
  }

  return <box flexDirection="column">{elements}</box>
}

/**
 * Format inline markdown (bold, code, etc.) - returns plain string
 * We use a simple approach to avoid React element nesting issues
 */
function formatInlineText(text: string, _theme: any): string {
  // Remove markdown formatting but keep the text readable
  return (
    text
      // Bold **text** -> text
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      // Italic *text* -> text
      .replace(/\*([^*]+)\*/g, '$1')
      // Inline code `code` -> code
      .replace(/`([^`]+)`/g, '$1')
      // Links [text](url) -> text
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  )
}
