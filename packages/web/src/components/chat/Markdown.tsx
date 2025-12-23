import type { Components } from "react-markdown";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";
import { CodeBlock } from "../tools/CodeBlock";

interface MarkdownProps {
	content: string;
	className?: string;
}

export function Markdown({ content, className }: MarkdownProps) {
	const components: Components = {
		// Code blocks
		code: ({ node, inline, className, children, ...props }) => {
			const match = /language-(\w+)/.exec(className || "");
			const language = match ? match[1] : undefined;
			const codeContent = String(children).replace(/\n$/, "");

			if (inline) {
				return (
					<code
						className="bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-sm font-mono"
						{...props}
					>
						{children}
					</code>
				);
			}

			return <CodeBlock code={codeContent} language={language} />;
		},

		// Headings
		h1: ({ children, ...props }) => (
			<h1
				className="text-2xl font-bold mt-6 mb-4 first:mt-0"
				{...props}
			>
				{children}
			</h1>
		),
		h2: ({ children, ...props }) => (
			<h2
				className="text-xl font-bold mt-5 mb-3 first:mt-0"
				{...props}
			>
				{children}
			</h2>
		),
		h3: ({ children, ...props }) => (
			<h3
				className="text-lg font-bold mt-4 mb-2 first:mt-0"
				{...props}
			>
				{children}
			</h3>
		),
		h4: ({ children, ...props }) => (
			<h4
				className="text-base font-bold mt-3 mb-2 first:mt-0"
				{...props}
			>
				{children}
			</h4>
		),
		h5: ({ children, ...props }) => (
			<h5
				className="text-sm font-bold mt-3 mb-2 first:mt-0"
				{...props}
			>
				{children}
			</h5>
		),
		h6: ({ children, ...props }) => (
			<h6
				className="text-xs font-bold mt-3 mb-2 first:mt-0"
				{...props}
			>
				{children}
			</h6>
		),

		// Paragraphs
		p: ({ children, ...props }) => (
			<p className="mb-4 last:mb-0 leading-relaxed" {...props}>
				{children}
			</p>
		),

		// Lists
		ul: ({ children, ...props }) => (
			<ul className="list-disc list-inside mb-4 space-y-1" {...props}>
				{children}
			</ul>
		),
		ol: ({ children, ...props }) => (
			<ol className="list-decimal list-inside mb-4 space-y-1" {...props}>
				{children}
			</ol>
		),
		li: ({ children, ...props }) => (
			<li className="leading-relaxed" {...props}>
				{children}
			</li>
		),

		// Links
		a: ({ children, href, ...props }) => (
			<a
				href={href}
				className="text-blue-600 dark:text-blue-400 hover:underline"
				target="_blank"
				rel="noopener noreferrer"
				{...props}
			>
				{children}
			</a>
		),

		// Blockquotes
		blockquote: ({ children, ...props }) => (
			<blockquote
				className="border-l-4 border-slate-300 dark:border-slate-600 pl-4 my-4 italic text-slate-700 dark:text-slate-300"
				{...props}
			>
				{children}
			</blockquote>
		),

		// Tables
		table: ({ children, ...props }) => (
			<div className="overflow-x-auto my-4">
				<table
					className="min-w-full border-collapse border border-slate-300 dark:border-slate-700"
					{...props}
				>
					{children}
				</table>
			</div>
		),
		thead: ({ children, ...props }) => (
			<thead className="bg-slate-100 dark:bg-slate-800" {...props}>
				{children}
			</thead>
		),
		tbody: ({ children, ...props }) => <tbody {...props}>{children}</tbody>,
		tr: ({ children, ...props }) => (
			<tr className="border-b border-slate-300 dark:border-slate-700" {...props}>
				{children}
			</tr>
		),
		th: ({ children, ...props }) => (
			<th
				className="px-4 py-2 text-left font-semibold border border-slate-300 dark:border-slate-700"
				{...props}
			>
				{children}
			</th>
		),
		td: ({ children, ...props }) => (
			<td
				className="px-4 py-2 border border-slate-300 dark:border-slate-700"
				{...props}
			>
				{children}
			</td>
		),

		// Horizontal rule
		hr: ({ ...props }) => (
			<hr className="my-6 border-slate-300 dark:border-slate-700" {...props} />
		),

		// Strong/Bold
		strong: ({ children, ...props }) => (
			<strong className="font-bold" {...props}>
				{children}
			</strong>
		),

		// Emphasis/Italic
		em: ({ children, ...props }) => (
			<em className="italic" {...props}>{children}</em>
		),

		// Delete/Strikethrough (GFM)
		del: ({ children, ...props }) => (
			<del className="line-through" {...props}>
				{children}
			</del>
		),
	};

	return (
		<div className={cn("prose dark:prose-invert max-w-none", className)}>
			<ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
				{content}
			</ReactMarkdown>
		</div>
	);
}
