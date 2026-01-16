/**
 * RichTextContent - Renders HTML content from Tiptap editor
 *
 * Safely renders rich text content with proper styling.
 * Used to display task descriptions and other tiptap content.
 */

import { cn } from "@/lib/utils";

interface RichTextContentProps {
	content: string;
	className?: string;
	/** If true, truncates to a single line with ellipsis */
	truncate?: boolean;
}

/**
 * Strips HTML tags and returns plain text
 */
function stripHtml(html: string): string {
	// Handle empty or whitespace-only content
	if (!html || !html.trim()) return "";

	// Check if it's just empty paragraph tags
	const emptyTags = /^(<p><\/p>|<p>\s*<\/p>|\s)*$/i;
	if (emptyTags.test(html)) return "";

	// Create a temporary element to extract text
	const temp = document.createElement("div");
	temp.innerHTML = html;
	return temp.textContent || temp.innerText || "";
}

/**
 * Checks if HTML content is effectively empty
 */
function isEmptyContent(html: string): boolean {
	if (!html || !html.trim()) return true;
	const text = stripHtml(html);
	return !text.trim();
}

export function RichTextContent({
	content,
	className,
	truncate = false,
}: RichTextContentProps) {
	// Don't render anything if content is empty
	if (isEmptyContent(content)) {
		return null;
	}

	// For truncated view, show plain text
	if (truncate) {
		const plainText = stripHtml(content);
		return (
			<span className={cn("line-clamp-1", className)}>{plainText}</span>
		);
	}

	// For full view, render HTML with prose styling
	return (
		<div
			className={cn(
				"prose prose-sm dark:prose-invert max-w-none",
				"prose-p:my-1 prose-p:leading-relaxed",
				"prose-headings:font-semibold prose-headings:my-2",
				"prose-ul:my-1 prose-ol:my-1 prose-li:my-0",
				"prose-pre:bg-muted prose-pre:rounded-md",
				"prose-code:bg-muted prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-sm",
				"prose-blockquote:border-l-2 prose-blockquote:border-muted-foreground/30 prose-blockquote:pl-4 prose-blockquote:italic",
				"prose-a:text-primary prose-a:underline",
				className,
			)}
			dangerouslySetInnerHTML={{ __html: content }}
		/>
	);
}

export { stripHtml, isEmptyContent };
