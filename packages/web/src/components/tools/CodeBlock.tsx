import { useEffect, useState } from "react";
import type { BundledLanguage, Highlighter } from "shiki";
import { createHighlighter } from "shiki";
import { cn } from "@/lib/utils";

interface CodeBlockProps {
	code: string;
	language?: string;
	filename?: string;
}

// Singleton highlighter instance
let highlighterInstance: Highlighter | null = null;
let highlighterPromise: Promise<Highlighter> | null = null;

async function getHighlighter(): Promise<Highlighter> {
	if (highlighterInstance) {
		return highlighterInstance;
	}

	if (highlighterPromise) {
		return highlighterPromise;
	}

	highlighterPromise = createHighlighter({
		themes: ["github-dark"],
		langs: [
			"javascript",
			"typescript",
			"python",
			"bash",
			"json",
			"css",
			"html",
			"jsx",
			"tsx",
			"markdown",
			"yaml",
			"sql",
		],
	}).then((hl) => {
		highlighterInstance = hl;
		return hl;
	});

	return highlighterPromise;
}

export function CodeBlock({ code, language, filename }: CodeBlockProps) {
	const [highlightedCode, setHighlightedCode] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!language) {
			setHighlightedCode(null);
			return;
		}

		let mounted = true;

		getHighlighter()
			.then((highlighter) => {
				if (!mounted) return;

				try {
					// Check if language is supported
					const langs = highlighter.getLoadedLanguages();
					const lang = (
						langs.includes(language as BundledLanguage)
							? language
							: "plaintext"
					) as BundledLanguage;

					const html = highlighter.codeToHtml(code, {
						lang,
						theme: "github-dark",
					});
					setHighlightedCode(html);
				} catch (error) {
					console.error("Failed to highlight code:", error);
					setHighlightedCode(null);
				}
			})
			.catch((error) => {
				console.error("Failed to load highlighter:", error);
				setHighlightedCode(null);
			});

		return () => {
			mounted = false;
		};
	}, [code, language]);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(code);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch (error) {
			console.error("Failed to copy code:", error);
		}
	};

	return (
		<div className="rounded-lg overflow-hidden border bg-slate-950 my-2">
			{/* Header with filename and language label */}
			<div className="bg-slate-900 px-3 py-2 flex items-center justify-between border-b border-slate-800">
				<div className="flex items-center gap-2">
					{filename && (
						<span className="text-sm font-mono text-slate-300">{filename}</span>
					)}
					{language && (
						<span className="text-xs font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
							{language}
						</span>
					)}
				</div>
				<button
					type="button"
					onClick={handleCopy}
					className={cn(
						"text-xs px-2 py-1 rounded transition-colors",
						copied
							? "bg-green-600 text-white"
							: "bg-slate-800 text-slate-300 hover:bg-slate-700"
					)}
				>
					{copied ? "Copied!" : "Copy"}
				</button>
			</div>

			{/* Code content */}
			<div className="relative">
				{highlightedCode ? (
					<div
						className="[&>pre]:!bg-slate-950 [&>pre]:!m-0 [&>pre]:p-4 [&>pre]:overflow-x-auto [&_code]:text-sm [&_code]:font-mono"
						// biome-ignore lint/security/noDangerouslySetInnerHtml: Shiki generates safe HTML
						dangerouslySetInnerHTML={{ __html: highlightedCode }}
					/>
				) : (
					<pre className="p-4 overflow-x-auto text-slate-50 text-sm font-mono">
						<code>{code}</code>
					</pre>
				)}
			</div>
		</div>
	);
}
