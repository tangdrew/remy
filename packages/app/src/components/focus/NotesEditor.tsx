/**
 * NotesEditor - Rich text editor for task notes using Tiptap
 *
 * Linear-inspired design with minimal chrome and focus on content.
 */

import { useEffect } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Link from "@tiptap/extension-link";
import { cn } from "@/lib/utils";

interface NotesEditorProps {
	content: string;
	onChange: (content: string) => void;
	placeholder?: string;
	className?: string;
	editable?: boolean;
}

export function NotesEditor({
	content,
	onChange,
	placeholder = "Add a description...",
	className,
	editable = true,
}: NotesEditorProps) {
	const editor = useEditor({
		extensions: [
			StarterKit.configure({
				heading: {
					levels: [1, 2, 3],
				},
				codeBlock: {
					HTMLAttributes: {
						class: "bg-muted rounded-md p-3 font-mono text-sm",
					},
				},
				code: {
					HTMLAttributes: {
						class: "bg-muted px-1.5 py-0.5 rounded text-sm font-mono",
					},
				},
				blockquote: {
					HTMLAttributes: {
						class: "border-l-2 border-muted-foreground/30 pl-4 italic",
					},
				},
			}),
			Placeholder.configure({
				placeholder,
				emptyEditorClass: "is-editor-empty",
			}),
			TaskList.configure({
				HTMLAttributes: {
					class: "not-prose",
				},
			}),
			TaskItem.configure({
				nested: true,
				HTMLAttributes: {
					class: "flex items-start gap-2",
				},
			}),
			Link.configure({
				openOnClick: true,
				HTMLAttributes: {
					class: "text-primary underline underline-offset-2",
				},
			}),
		],
		content,
		editable,
		editorProps: {
			attributes: {
				class: cn(
					"prose prose-sm dark:prose-invert max-w-none focus:outline-none",
					"prose-headings:font-semibold prose-headings:tracking-tight",
					"prose-h1:text-xl prose-h2:text-lg prose-h3:text-base",
					"prose-p:leading-relaxed prose-p:my-2",
					"prose-ul:my-2 prose-ol:my-2 prose-li:my-0.5",
					"prose-pre:bg-muted prose-pre:rounded-md",
					"min-h-[100px]",
				),
			},
		},
		onUpdate: ({ editor }) => {
			onChange(editor.getHTML());
		},
	});

	// Update content when it changes externally
	useEffect(() => {
		if (editor && content !== editor.getHTML()) {
			editor.commands.setContent(content);
		}
	}, [content, editor]);

	// Update editable state
	useEffect(() => {
		if (editor) {
			editor.setEditable(editable);
		}
	}, [editable, editor]);

	return (
		<div className={cn("relative", className)}>
			<EditorContent
				editor={editor}
				className={cn(
					"[&_.is-editor-empty:first-child::before]:text-muted-foreground",
					"[&_.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
					"[&_.is-editor-empty:first-child::before]:float-left",
					"[&_.is-editor-empty:first-child::before]:h-0",
					"[&_.is-editor-empty:first-child::before]:pointer-events-none",
				)}
			/>
		</div>
	);
}
