/**
 * CodeBlock - Syntax-highlighted code block with copy functionality
 * Uses Shiki for syntax highlighting with GitHub Dark theme
 */

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { type BundledLanguage, type BundledTheme, codeToHtml } from "shiki";
import { cn } from "@/lib/utils";

interface CodeBlockProps {
	children: string;
	language?: string;
	className?: string;
}

/**
 * CodeBlock - Syntax highlighted code with copy button
 *
 * Simple interface: Pass code and language
 * Deep implementation: Shiki highlighting, copy functionality, loading states
 */
export function CodeBlock({
	children,
	language = "text",
	className,
}: CodeBlockProps) {
	const [html, setHtml] = useState<string>("");
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		const highlightCode = async () => {
			try {
				const highlighted = await codeToHtml(children, {
					lang: language as BundledLanguage,
					theme: "github-dark" as BundledTheme,
					defaultColor: false,
				});
				setHtml(highlighted);
			} catch {
				// Fallback if language is not recognized
				const highlighted = await codeToHtml(children, {
					lang: "text",
					theme: "github-dark" as BundledTheme,
					defaultColor: false,
				});
				setHtml(highlighted);
			}
		};

		highlightCode();
	}, [children, language]);

	const handleCopy = async () => {
		await navigator.clipboard.writeText(children);
		setCopied(true);
		setTimeout(() => setCopied(false), 2000);
	};

	return (
		<div className={cn("group relative my-4", className)}>
			{/* Header with language and copy button */}
			<div className="flex items-center justify-between rounded-t-lg border border-b-0 border-border bg-muted px-4 py-2">
				<span className="text-xs font-medium text-muted-foreground">
					{language}
				</span>
				<button
					type="button"
					onClick={handleCopy}
					className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
					aria-label="Copy code"
				>
					{copied ? (
						<>
							<Check className="size-3.5" />
							<span>Copied!</span>
						</>
					) : (
						<>
							<Copy className="size-3.5" />
							<span>Copy</span>
						</>
					)}
				</button>
			</div>

			{/* Code content */}
			<div className="overflow-x-auto rounded-b-lg border border-border bg-[#0d1117]">
				{html ? (
					<div
						className="[&>pre]:m-0 [&>pre]:rounded-none [&>pre]:border-0 [&>pre]:bg-transparent [&>pre]:p-4 [&>pre]:text-sm [&>pre]:leading-relaxed"
						// biome-ignore lint/security/noDangerouslySetInnerHtml: Shiki output is sanitized
						dangerouslySetInnerHTML={{ __html: html }}
					/>
				) : (
					<pre className="m-0 overflow-x-auto p-4 text-sm leading-relaxed">
						<code>{children}</code>
					</pre>
				)}
			</div>
		</div>
	);
}
