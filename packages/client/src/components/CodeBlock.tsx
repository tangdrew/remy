/**
 * CodeBlock Component
 *
 * Renders code blocks with syntax highlighting and language indicators.
 */

import { TextAttributes } from '@opentui/core'
import { useTheme } from '../theme'

export interface CodeBlockProps {
  code: string
  language?: string
}

/**
 * Token types for syntax highlighting
 */
type TokenType =
  | 'keyword'
  | 'string'
  | 'number'
  | 'comment'
  | 'function'
  | 'variable'
  | 'type'
  | 'operator'
  | 'default'

interface Token {
  type: TokenType
  value: string
}

/**
 * Simple regex-based tokenizer for basic syntax highlighting
 */
function tokenize(code: string, language: string): Token[] {
  const tokens: Token[] = []

  // Language-specific keywords
  const keywords: Record<string, string[]> = {
    typescript: [
      'const',
      'let',
      'var',
      'function',
      'class',
      'interface',
      'type',
      'import',
      'export',
      'from',
      'async',
      'await',
      'return',
      'if',
      'else',
      'for',
      'while',
      'switch',
      'case',
      'break',
      'continue',
      'try',
      'catch',
      'throw',
      'new',
      'this',
      'super',
      'extends',
      'implements',
    ],
    javascript: [
      'const',
      'let',
      'var',
      'function',
      'class',
      'import',
      'export',
      'from',
      'async',
      'await',
      'return',
      'if',
      'else',
      'for',
      'while',
      'switch',
      'case',
      'break',
      'continue',
      'try',
      'catch',
      'throw',
      'new',
      'this',
      'super',
      'extends',
    ],
    python: [
      'def',
      'class',
      'import',
      'from',
      'return',
      'if',
      'elif',
      'else',
      'for',
      'while',
      'break',
      'continue',
      'try',
      'except',
      'finally',
      'raise',
      'with',
      'as',
      'async',
      'await',
      'lambda',
      'yield',
    ],
    bash: [
      'if',
      'then',
      'else',
      'elif',
      'fi',
      'for',
      'while',
      'do',
      'done',
      'case',
      'esac',
      'function',
      'return',
      'exit',
    ],
  }

  const langKeywords = keywords[language] || []

  // Patterns for different token types
  const patterns = [
    // Single-line comments
    {
      regex: /(\/\/.*|#.*)/,
      type: 'comment' as TokenType,
    },
    // Multi-line comments (simplified)
    {
      regex: /(\/\*[\s\S]*?\*\/)/,
      type: 'comment' as TokenType,
    },
    // Strings (double and single quotes)
    {
      regex: /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/,
      type: 'string' as TokenType,
    },
    // Numbers
    {
      regex: /\b(\d+\.?\d*)\b/,
      type: 'number' as TokenType,
    },
    // Function calls (word followed by opening paren)
    {
      regex: /\b([a-zA-Z_][a-zA-Z0-9_]*)\s*(?=\()/,
      type: 'function' as TokenType,
    },
  ]

  let remaining = code
  let _offset = 0

  while (remaining.length > 0) {
    let matched = false

    // Try to match patterns
    for (const pattern of patterns) {
      const match = remaining.match(pattern.regex)
      if (match && match.index === 0) {
        tokens.push({
          type: pattern.type,
          value: match[0],
        })
        _offset += match[0].length
        remaining = remaining.slice(match[0].length)
        matched = true
        break
      }
    }

    if (!matched) {
      // Check for keywords
      const wordMatch = remaining.match(/^[a-zA-Z_][a-zA-Z0-9_]*/)
      if (wordMatch && langKeywords.includes(wordMatch[0])) {
        tokens.push({
          type: 'keyword',
          value: wordMatch[0],
        })
        _offset += wordMatch[0].length
        remaining = remaining.slice(wordMatch[0].length)
      } else {
        // Default: consume one character
        const char = remaining[0]
        if (char) {
          tokens.push({
            type: 'default',
            value: char,
          })
        }
        _offset += 1
        remaining = remaining.slice(1)
      }
    }
  }

  return tokens
}

/**
 * CodeBlock component with syntax highlighting
 */
export function CodeBlock({ code, language = 'text' }: CodeBlockProps) {
  const { theme } = useTheme()
  const tokens = tokenize(code, language.toLowerCase())

  return (
    <box flexDirection="column" marginBottom={1}>
      {/* Language indicator and copy hint */}
      <box marginBottom={1}>
        <text fg={theme.colors.muted} attributes={TextAttributes.DIM}>
          ┌─ {language.toUpperCase()}
        </text>
        <text fg={theme.colors.muted} attributes={TextAttributes.DIM}>
          {' '}
          (code block)
        </text>
      </box>

      {/* Code content with syntax highlighting */}
      <box
        flexDirection="column"
        borderStyle="single"
        borderColor={theme.colors.border}
        padding={1}
        marginLeft={2}
      >
        <box flexDirection="row" flexWrap="wrap">
          {tokens.map((token, i) => {
            const color =
              token.type === 'default'
                ? theme.colors.foreground
                : (theme.colors.syntax[token.type] ?? theme.colors.foreground)

            return (
              <text key={i} fg={color}>
                {token.value ?? ''}
              </text>
            )
          })}
        </box>
      </box>
    </box>
  )
}
