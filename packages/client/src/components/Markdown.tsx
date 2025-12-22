/**
 * Markdown Component
 *
 * Parses and renders markdown content with @opentui primitives.
 */

import { TextAttributes } from "@opentui/core";
import { useTheme } from "../theme";
import { CodeBlock } from "./CodeBlock";

export interface MarkdownProps {
  content: string;
}

/**
 * Parse markdown content into structured nodes
 */
interface MarkdownNode {
  type:
    | "paragraph"
    | "heading"
    | "code-block"
    | "list"
    | "list-item"
    | "text"
    | "bold"
    | "italic"
    | "code"
    | "link";
  content?: string;
  level?: number; // for headings
  language?: string; // for code blocks
  children?: MarkdownNode[];
  url?: string; // for links
}

/**
 * Simple markdown parser
 *
 * Supports:
 * - Headers (# ## ###)
 * - Bold (**text**)
 * - Italic (*text*)
 * - Inline code (`code`)
 * - Code blocks (```lang\ncode\n```)
 * - Lists (- item or * item)
 * - Links ([text](url))
 */
function parseMarkdown(content: string): MarkdownNode[] {
  const lines = content.split("\n");
  const nodes: MarkdownNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (!line) {
      i++;
      continue;
    }

    // Code blocks
    if (line.startsWith("```")) {
      const language = line.slice(3).trim() || "text";
      const codeLines: string[] = [];
      i++;

      while (i < lines.length) {
        const currentLine = lines[i];
        if (!currentLine || currentLine.startsWith("```")) break;
        codeLines.push(currentLine);
        i++;
      }

      nodes.push({
        type: "code-block",
        content: codeLines.join("\n"),
        language,
      });
      i++; // Skip closing ```
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch && headingMatch[1] && headingMatch[2]) {
      nodes.push({
        type: "heading",
        level: headingMatch[1].length,
        content: headingMatch[2],
      });
      i++;
      continue;
    }

    // Lists
    const listMatch = line.match(/^[\s]*[-*]\s+(.+)$/);
    if (listMatch) {
      const listItems: MarkdownNode[] = [];

      while (i < lines.length) {
        const currentLine = lines[i];
        if (!currentLine) break;
        const itemMatch = currentLine.match(/^[\s]*[-*]\s+(.+)$/);
        if (!itemMatch || !itemMatch[1]) break;

        listItems.push({
          type: "list-item",
          children: parseInline(itemMatch[1]),
        });
        i++;
      }

      nodes.push({
        type: "list",
        children: listItems,
      });
      continue;
    }

    // Empty lines
    if (line.trim() === "") {
      i++;
      continue;
    }

    // Paragraphs
    nodes.push({
      type: "paragraph",
      children: parseInline(line),
    });
    i++;
  }

  return nodes;
}

/**
 * Parse inline markdown elements (bold, italic, code, links)
 */
function parseInline(text: string): MarkdownNode[] {
  const nodes: MarkdownNode[] = [];
  let remaining = text;

  while (remaining.length > 0) {
    // Bold (**text**)
    const boldMatch = remaining.match(/^\*\*([^*]+)\*\*/);
    if (boldMatch) {
      nodes.push({
        type: "bold",
        content: boldMatch[1],
      });
      remaining = remaining.slice(boldMatch[0].length);
      continue;
    }

    // Italic (*text*)
    const italicMatch = remaining.match(/^\*([^*]+)\*/);
    if (italicMatch) {
      nodes.push({
        type: "italic",
        content: italicMatch[1],
      });
      remaining = remaining.slice(italicMatch[0].length);
      continue;
    }

    // Inline code (`code`)
    const codeMatch = remaining.match(/^`([^`]+)`/);
    if (codeMatch) {
      nodes.push({
        type: "code",
        content: codeMatch[1],
      });
      remaining = remaining.slice(codeMatch[0].length);
      continue;
    }

    // Links ([text](url))
    const linkMatch = remaining.match(/^\[([^\]]+)\]\(([^)]+)\)/);
    if (linkMatch) {
      nodes.push({
        type: "link",
        content: linkMatch[1],
        url: linkMatch[2],
      });
      remaining = remaining.slice(linkMatch[0].length);
      continue;
    }

    // Regular text - consume until next special character
    const textMatch = remaining.match(/^[^*`[]+/);
    if (textMatch) {
      nodes.push({
        type: "text",
        content: textMatch[0],
      });
      remaining = remaining.slice(textMatch[0].length);
      continue;
    }

    // Fallback: consume one character
    nodes.push({
      type: "text",
      content: remaining[0],
    });
    remaining = remaining.slice(1);
  }

  return nodes;
}

/**
 * Render inline markdown nodes
 */
function renderInline(nodes: MarkdownNode[], theme: any) {
  return nodes.map((node, i) => {
    switch (node.type) {
      case "bold":
        return (
          <text key={i} attributes={TextAttributes.BOLD}>
            {node.content}
          </text>
        );
      case "italic":
        return (
          <text key={i} attributes={TextAttributes.ITALIC}>
            {node.content}
          </text>
        );
      case "code":
        return (
          <text key={i} fg={theme.colors.syntax.string}>
            `{node.content}`
          </text>
        );
      case "link":
        return (
          <text
            key={i}
            fg={theme.colors.info}
            attributes={TextAttributes.UNDERLINE}
          >
            {node.content}
          </text>
        );
      case "text":
      default:
        return <text key={i}>{node.content}</text>;
    }
  });
}

/**
 * Markdown component
 */
export function Markdown({ content }: MarkdownProps) {
  const { theme } = useTheme();
  const nodes = parseMarkdown(content);

  return (
    <box flexDirection="column">
      {nodes.map((node, i) => {
        switch (node.type) {
          case "heading":
            return (
              <box key={i} marginBottom={1}>
                <text
                  fg={theme.colors.primary}
                  attributes={TextAttributes.BOLD}
                >
                  {"#".repeat(node.level || 1)} {node.content}
                </text>
              </box>
            );

          case "code-block":
            return (
              <CodeBlock
                key={i}
                code={node.content || ""}
                language={node.language}
              />
            );

          case "list":
            return (
              <box key={i} flexDirection="column" marginBottom={1}>
                {node.children?.map((item, j) => (
                  <box key={j} marginLeft={2}>
                    <text fg={theme.colors.primary}>• </text>
                    <text>{renderInline(item.children || [], theme)}</text>
                  </box>
                ))}
              </box>
            );

          case "paragraph":
            return (
              <box key={i} marginBottom={1}>
                <text>{renderInline(node.children || [], theme)}</text>
              </box>
            );

          default:
            return null;
        }
      })}
    </box>
  );
}
