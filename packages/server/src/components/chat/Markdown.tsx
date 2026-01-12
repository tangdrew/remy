/**
 * Markdown - Markdown renderer with code block support
 */

import type { Components } from 'react-markdown'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '@/lib/utils'

interface MarkdownProps {
  children: string
  className?: string
}

export function Markdown({ children, className }: MarkdownProps) {
  const components: Components = {
    // Code blocks
    code(props) {
      const { className, children, node, ...rest } = props
      const match = /language-(\w+)/.exec(className || '')

      // Check if this is a block-level code element (has a language)
      if (match && node?.position) {
        return (
          <pre className="my-3 overflow-x-auto rounded-md bg-muted p-3">
            <code className={cn('font-mono text-sm', className)} {...rest}>
              {children}
            </code>
          </pre>
        )
      }

      // Inline code
      return (
        <code
          className="rounded bg-muted px-1.5 py-0.5 font-mono text-sm text-foreground"
          {...rest}
        >
          {children}
        </code>
      )
    },

    // Links
    a({ href, children, ...props }) {
      return (
        <a
          href={href}
          className="text-primary underline decoration-primary/30 underline-offset-2 transition-colors hover:decoration-primary"
          target="_blank"
          rel="noopener noreferrer"
          {...props}
        >
          {children}
        </a>
      )
    },

    // Headings
    h1({ children, ...props }) {
      return (
        <h1 className="mb-4 mt-6 text-2xl font-semibold" {...props}>
          {children}
        </h1>
      )
    },
    h2({ children, ...props }) {
      return (
        <h2 className="mb-3 mt-5 text-xl font-semibold" {...props}>
          {children}
        </h2>
      )
    },
    h3({ children, ...props }) {
      return (
        <h3 className="mb-2 mt-4 text-lg font-semibold" {...props}>
          {children}
        </h3>
      )
    },

    // Lists
    ul({ children, ...props }) {
      return (
        <ul className="my-3 ml-6 list-disc space-y-1" {...props}>
          {children}
        </ul>
      )
    },
    ol({ children, ...props }) {
      return (
        <ol className="my-3 ml-6 list-decimal space-y-1" {...props}>
          {children}
        </ol>
      )
    },
    li({ children, ...props }) {
      return (
        <li className="leading-relaxed" {...props}>
          {children}
        </li>
      )
    },

    // Blockquotes
    blockquote({ children, ...props }) {
      return (
        <blockquote
          className="my-3 border-l-4 border-primary/30 pl-4 italic text-muted-foreground"
          {...props}
        >
          {children}
        </blockquote>
      )
    },

    // Paragraphs
    p({ children, ...props }) {
      return (
        <p className="mb-3 leading-relaxed last:mb-0" {...props}>
          {children}
        </p>
      )
    },

    // Tables
    table({ children, ...props }) {
      return (
        <div className="my-4 overflow-x-auto">
          <table className="w-full border-collapse" {...props}>
            {children}
          </table>
        </div>
      )
    },
    thead({ children, ...props }) {
      return (
        <thead className="border-b border-border" {...props}>
          {children}
        </thead>
      )
    },
    tbody({ children, ...props }) {
      return <tbody {...props}>{children}</tbody>
    },
    tr({ children, ...props }) {
      return (
        <tr className="border-b border-border last:border-0" {...props}>
          {children}
        </tr>
      )
    },
    th({ children, ...props }) {
      return (
        <th className="px-3 py-2 text-left font-semibold text-foreground" {...props}>
          {children}
        </th>
      )
    },
    td({ children, ...props }) {
      return (
        <td className="px-3 py-2 text-muted-foreground" {...props}>
          {children}
        </td>
      )
    },

    // Horizontal rule
    hr({ ...props }) {
      return <hr className="my-6 border-border" {...props} />
    },
  }

  return (
    <div className={cn('markdown', className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  )
}
