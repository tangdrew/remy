/**
 * MessageInput - Auto-resizing textarea with send button
 * Supports Enter to send, task mentions (@task), and file attachments
 */

import type { Task } from "@remy/core/types/task";
import { ArrowUp, Loader2 } from "lucide-react";
import {
	forwardRef,
	type KeyboardEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { triggerRun } from "@/lib/hub-client";
import { cn } from "@/lib/utils";
import { sendMessage } from "@/lib/zero-mutations";
import { useZero } from "../../store/zero";
import { TaskMentionPopup } from "../TaskMentionPopup";

// Wrapper component to avoid biome lint errors for contenteditable
const Editor = forwardRef<
	HTMLDivElement,
	React.HTMLAttributes<HTMLDivElement> & { contentEditable?: boolean }
>((props, ref) => <div ref={ref} {...props} />);
Editor.displayName = "Editor";

interface MessageInputProps {
	threadId: string;
	className?: string;
	onMessageSent?: () => void;
}

// Data attribute used to identify task mention chips
const MENTION_DATA_ATTR = "data-task-mention";

/**
 * Extract plain text content from the contenteditable, converting chips back to syntax
 */
function getContentAsText(element: HTMLElement): string {
	let result = "";

	for (const node of element.childNodes) {
		if (node.nodeType === Node.TEXT_NODE) {
			result += node.textContent ?? "";
		} else if (node.nodeType === Node.ELEMENT_NODE) {
			const el = node as HTMLElement;
			if (el.hasAttribute(MENTION_DATA_ATTR)) {
				// Convert chip back to mention syntax
				const taskId = el.getAttribute("data-task-id") ?? "";
				const title =
					el.getAttribute("data-task-title") ?? el.textContent ?? "";
				result += `@task[${taskId}](${title})`;
			} else if (el.tagName === "BR") {
				result += "\n";
			} else {
				// Recurse for other elements
				result += getContentAsText(el);
			}
		}
	}

	return result;
}

/**
 * Create a chip element for a task mention
 */
function createChipElement(taskId: string, title: string): HTMLSpanElement {
	const chip = document.createElement("span");
	chip.setAttribute(MENTION_DATA_ATTR, "true");
	chip.setAttribute("data-task-id", taskId);
	chip.setAttribute("data-task-title", title);
	chip.contentEditable = "false";
	chip.className =
		"inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded text-xs bg-primary/10 text-primary border border-primary/20 align-middle select-none";
	chip.textContent = title;
	return chip;
}

/**
 * Get text before cursor in contenteditable
 */
function getTextBeforeCursor(element: HTMLElement): string {
	const selection = window.getSelection();
	if (!selection || selection.rangeCount === 0) return "";

	const range = selection.getRangeAt(0);
	const preRange = document.createRange();
	preRange.selectNodeContents(element);
	preRange.setEnd(range.startContainer, range.startOffset);

	const fragment = preRange.cloneContents();
	const div = document.createElement("div");
	div.appendChild(fragment);

	return getContentAsText(div);
}

/**
 * MessageInput - Rich text input with task mentions and auto-resize
 *
 * Simple interface: Just provide threadId and callback
 * Deep implementation: Contenteditable handling, mentions, keyboard shortcuts
 */
export function MessageInput({
	threadId,
	className,
	onMessageSent,
}: MessageInputProps) {
	const zero = useZero();
	const [isSending, setIsSending] = useState(false);
	const [isEmpty, setIsEmpty] = useState(true);
	const editorRef = useRef<HTMLDivElement>(null);
	const [mentionOpen, setMentionOpen] = useState(false);
	const [mentionQuery, setMentionQuery] = useState("");

	// Check if editor is empty
	const updateEmptyState = useCallback(() => {
		const editor = editorRef.current;
		if (editor) {
			const text = getContentAsText(editor).trim();
			setIsEmpty(text.length === 0);
		}
	}, []);

	// Handle input changes
	const handleInput = useCallback(() => {
		updateEmptyState();

		const editor = editorRef.current;
		if (!editor) return;

		const textBefore = getTextBeforeCursor(editor);
		const mentionMatch = textBefore.match(/@(\w*)$/);

		if (mentionMatch) {
			setMentionOpen(true);
			setMentionQuery(mentionMatch[1] ?? "");
		} else {
			setMentionOpen(false);
			setMentionQuery("");
		}
	}, [updateEmptyState]);

	// Handle sending message
	const handleSend = useCallback(async () => {
		const editor = editorRef.current;
		if (!editor || isSending) return;

		const content = getContentAsText(editor).trim();
		if (!content) return;

		setIsSending(true);
		try {
			// Create messages via Zero mutations (instant local update)
			const { assistantMessageId } = await sendMessage(zero, threadId, content);

			// Clear editor immediately for responsive feel
			editor.innerHTML = "";
			updateEmptyState();
			onMessageSent?.();

			// Trigger agent run on hub (streaming will happen via useMessageStream in MessageBubble)
			await triggerRun(threadId, assistantMessageId);
		} catch (error) {
			console.error("Failed to send message:", error);
		} finally {
			setIsSending(false);
			editor.focus();
		}
	}, [zero, isSending, threadId, onMessageSent, updateEmptyState]);

	// Handle task selection from popup
	const handleTaskSelect = useCallback(
		(task: Task) => {
			const editor = editorRef.current;
			if (!editor) return;

			const selection = window.getSelection();
			if (!selection || selection.rangeCount === 0) return;

			const range = selection.getRangeAt(0);

			// Find and remove the @query text
			const textBefore = getTextBeforeCursor(editor);
			const mentionMatch = textBefore.match(/@(\w*)$/);

			if (mentionMatch) {
				// Delete the @query characters
				const deleteLength = mentionMatch[0].length;

				// Move range start back to delete the @query
				for (let i = 0; i < deleteLength; i++) {
					selection.modify("extend", "backward", "character");
				}
				range.deleteContents();

				// Insert the chip
				const chip = createChipElement(task.id, task.title);
				range.insertNode(chip);

				// Add a space after and move cursor there
				const space = document.createTextNode("\u00A0"); // Non-breaking space
				chip.after(space);

				// Move cursor after the space
				const newRange = document.createRange();
				newRange.setStartAfter(space);
				newRange.collapse(true);
				selection.removeAllRanges();
				selection.addRange(newRange);
			}

			setMentionOpen(false);
			setMentionQuery("");
			updateEmptyState();
			editor.focus();
		},
		[updateEmptyState],
	);

	// Handle keyboard events
	const handleKeyDown = useCallback(
		(e: KeyboardEvent<HTMLDivElement>) => {
			// Let popup handle navigation keys
			if (
				mentionOpen &&
				["Enter", "ArrowUp", "ArrowDown", "Escape"].includes(e.key)
			) {
				return;
			}

			// Enter to send (without shift)
			if (e.key === "Enter" && !e.shiftKey) {
				e.preventDefault();
				handleSend();
			}
		},
		[mentionOpen, handleSend],
	);

	// Focus editor on mount
	useEffect(() => {
		editorRef.current?.focus();
	}, []);

	const isDisabled = isEmpty || isSending;

	return (
		<div className={cn("px-6 py-6 pb-8", className)}>
			<div className="relative mx-auto flex w-full max-w-3xl flex-col rounded-xl border border-border/50 bg-muted/40 transition-all duration-200 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20">
				<div className="relative">
					{/* Placeholder */}
					{isEmpty && (
						<div
							className="pointer-events-none absolute inset-0 px-4 py-3.5 pr-12 text-sm text-muted-foreground/70"
							aria-hidden="true"
						>
							Message Remy...
						</div>
					)}

					<Editor
						ref={editorRef}
						contentEditable={!isSending}
						onInput={handleInput}
						onKeyDown={handleKeyDown}
						suppressContentEditableWarning
						tabIndex={0}
						className={cn(
							"w-full min-h-[52px] max-h-[200px] overflow-y-auto",
							"border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none",
							"px-4 py-3.5 pr-12 text-sm",
							"disabled:opacity-50",
							"[&:empty]:min-h-[52px]",
						)}
					/>
				</div>

				<div className="absolute bottom-2 right-2 z-20">
					<button
						onClick={handleSend}
						disabled={isDisabled}
						type="button"
						className={cn(
							"inline-flex h-8 w-8 items-center justify-center rounded-lg",
							isDisabled
								? "bg-transparent text-muted-foreground"
								: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90",
							"transition-all duration-200",
							"focus:outline-none focus:ring-2 focus:ring-primary/50",
						)}
						aria-label="Send message"
					>
						{isSending ? (
							<Loader2 className="h-4 w-4 animate-spin" />
						) : (
							<ArrowUp className="h-4 w-4" />
						)}
					</button>
				</div>

				<TaskMentionPopup
					query={mentionQuery}
					open={mentionOpen}
					onSelect={handleTaskSelect}
					onClose={() => {
						setMentionOpen(false);
						setMentionQuery("");
					}}
				/>
			</div>

			<div className="mt-2 text-center">
				<p className="text-[10px] text-muted-foreground/60">
					Remy can make mistakes. Please verify important information.
				</p>
			</div>
		</div>
	);
}
