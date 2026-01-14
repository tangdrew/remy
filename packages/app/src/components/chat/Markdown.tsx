/**
 * Markdown - Memoized markdown renderer with code block support
 *
 * This component is designed to avoid re-rendering markdown multiple times
 * by memoizing the components object and using React.memo.
 */

import { memo, useMemo } from "react";
import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import { CodeBlock } from "./CodeBlock";

interface MarkdownProps {
	children: string;
	className?: string;
}

/**
 * Memoized Markdown component to prevent unnecessary re-renders
 */
export const Markdown = memo(function Markdown({
	children,
	className,
}: MarkdownProps) {
	// Memoize the remark plugins array
	const remarkPlugins = useMemo(() => [remarkGfm], []);

	// Memoize the components object to prevent recreation on every render
	const components: Components = useMemo(
		() => ({
			// Code blocks - delegate to CodeBlock component
			code(props) {
				const { className, children, node, ...rest } = props;
				const match = /language-(\w+)/.exec(className || "");
				const language = match ? match[1] : "text";

				// Check if this is a block-level code element
				if (match && node?.position) {
					return (
						<CodeBlock language={language}>
							{String(children).replace(/\n$/, "")}
						</CodeBlock>
					);
				}

				// Inline code
				return (
					<code
						className="rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground"
						{...rest}
					>
						{children}
					</code>
				);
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
				);
			},

			// Headings
			h1({ children, ...props }) {
				return (
					<h1
						className="mb-3 mt-4 text-lg font-semibold first:mt-0"
						{...props}
					>
						{children}
					</h1>
				);
			},
			h2({ children, ...props }) {
				return (
					<h2
						className="mb-2 mt-3 text-base font-semibold first:mt-0"
						{...props}
					>
						{children}
					</h2>
				);
			},
			h3({ children, ...props }) {
				return (
					<h3 className="mb-2 mt-3 text-sm font-semibold first:mt-0" {...props}>
						{children}
					</h3>
				);
			},

			// Lists
			ul({ children, ...props }) {
				return (
					<ul className="my-2 ml-4 list-disc space-y-1" {...props}>
						{children}
					</ul>
				);
			},
			ol({ children, ...props }) {
				return (
					<ol className="my-2 ml-4 list-decimal space-y-1" {...props}>
						{children}
					</ol>
				);
			},
			li({ children, ...props }) {
				return (
					<li className="leading-relaxed" {...props}>
						{children}
					</li>
				);
			},

			// Blockquotes
			blockquote({ children, ...props }) {
				return (
					<blockquote
						className="my-2 border-l-2 border-primary/30 pl-4 italic text-muted-foreground"
						{...props}
					>
						{children}
					</blockquote>
				);
			},

			// Paragraphs
			p({ children, ...props }) {
				return (
					<p className="mb-2 leading-relaxed last:mb-0" {...props}>
						{children}
					</p>
				);
			},

			// Tables
			table({ children, ...props }) {
				return (
					<div className="my-3 overflow-x-auto">
						<table className="w-full border-collapse text-sm" {...props}>
							{children}
						</table>
					</div>
				);
			},
			thead({ children, ...props }) {
				return (
					<thead className="border-b border-border" {...props}>
						{children}
					</thead>
				);
			},
			tbody({ children, ...props }) {
				return <tbody {...props}>{children}</tbody>;
			},
			tr({ children, ...props }) {
				return (
					<tr className="border-b border-border last:border-0" {...props}>
						{children}
					</tr>
				);
			},
			th({ children, ...props }) {
				return (
					<th
						className="px-3 py-2 text-left font-semibold text-foreground"
						{...props}
					>
						{children}
					</th>
				);
			},
			td({ children, ...props }) {
				return (
					<td className="px-3 py-2 text-muted-foreground" {...props}>
						{children}
					</td>
				);
			},

			// Horizontal rule
			hr({ ...props }) {
				return <hr className="my-4 border-border" {...props} />;
			},
		}),
		[],
	);

	return (
		<div className={cn("markdown", className)}>
			<ReactMarkdown remarkPlugins={remarkPlugins} components={components}>
				{children}
			</ReactMarkdown>
		</div>
	);
});
