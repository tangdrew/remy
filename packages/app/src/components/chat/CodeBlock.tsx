/**
 * CodeBlock - Syntax-highlighted code block with copy functionality
 *
 * Uses Shiki for syntax highlighting with async loading and memoization
 * to prevent performance issues with multiple code blocks.
 */

import { Check, Copy } from "lucide-react";
import { memo, useEffect, useState } from "react";
import { type BundledLanguage, type BundledTheme, codeToHtml } from "shiki";
import { cn } from "@/lib/utils";

interface CodeBlockProps {
	children: string;
	language?: string;
	className?: string;
}

/**
 * Memoized CodeBlock to prevent re-highlighting on parent re-renders
 */
export const CodeBlock = memo(function CodeBlock({
	children,
	language = "text",
	className,
}: CodeBlockProps) {
	const [html, setHtml] = useState<string>("");
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		let cancelled = false;

		const highlightCode = async () => {
			try {
				const highlighted = await codeToHtml(children, {
					lang: language as BundledLanguage,
					theme: "github-dark" as BundledTheme,
					defaultColor: false,
				});
				if (!cancelled) {
					setHtml(highlighted);
				}
			} catch {
				// Fallback if language is not recognized
				try {
					const highlighted = await codeToHtml(children, {
						lang: "text",
						theme: "github-dark" as BundledTheme,
						defaultColor: false,
					});
					if (!cancelled) {
						setHtml(highlighted);
					}
				} catch {
					// If even text fails, just leave it empty (will show fallback)
				}
			}
		};

		highlightCode();

		return () => {
			cancelled = true;
		};
	}, [children, language]);

	const handleCopy = async () => {
		await navigator.clipboard.writeText(children);
		setCopied(true);
		setTimeout(() => setCopied(false), 2000);
	};

	return (
		<div className={cn("group relative my-3", className)}>
			{/* Header with language and copy button */}
			<div className="flex items-center justify-between rounded-t-md border border-b-0 border-border bg-muted px-3 py-1.5">
				<span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
					{language}
				</span>
				<button
					type="button"
					onClick={handleCopy}
					className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
					aria-label="Copy code"
				>
					{copied ? (
						<>
							<Check className="size-3" />
							<span>Copied!</span>
						</>
					) : (
						<>
							<Copy className="size-3" />
							<span>Copy</span>
						</>
					)}
				</button>
			</div>

			{/* Code content */}
			<div className="overflow-x-auto rounded-b-md border border-border bg-[#0d1117]">
				{html ? (
					<div
						className="[&>pre]:m-0 [&>pre]:rounded-none [&>pre]:border-0 [&>pre]:bg-transparent [&>pre]:p-3 [&>pre]:text-xs [&>pre]:leading-relaxed"
						// biome-ignore lint/security/noDangerouslySetInnerHtml: Shiki output is sanitized
						dangerouslySetInnerHTML={{ __html: html }}
					/>
				) : (
					<pre className="m-0 overflow-x-auto p-3 text-xs leading-relaxed text-gray-300">
						<code>{children}</code>
					</pre>
				)}
			</div>
		</div>
	);
});
