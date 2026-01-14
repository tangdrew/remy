/**
 * QuickCaptureModal - Minimal modal for fast inbox task capture
 * Features: Title input, #tag parsing, auto-save to inbox status, Enter to submit, Escape to close
 */

import { useEffect, useId, useState } from "react";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTasks } from "@/hooks/use-tasks";

interface QuickCaptureModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onTaskCreated?: () => void;
}

/**
 * Parse hashtags from title text
 * Example: "Buy groceries #shopping #urgent" -> { title: "Buy groceries", tags: ["shopping", "urgent"] }
 */
function parseTagsFromTitle(input: string): { title: string; tags: string[] } {
	const tagRegex = /#(\w+)/g;
	const tags: string[] = [];

	// Extract all tags
	let match = tagRegex.exec(input);
	while (match !== null) {
		tags.push(match[1]);
		match = tagRegex.exec(input);
	}

	// Remove tags from title
	const title = input.replace(tagRegex, "").trim().replace(/\s+/g, " ");

	return { title, tags };
}

export function QuickCaptureModal({
	open,
	onOpenChange,
	onTaskCreated,
}: QuickCaptureModalProps) {
	const titleId = useId();
	const { createTask } = useTasks();
	const [titleInput, setTitleInput] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);

	// Reset form when modal opens/closes
	useEffect(() => {
		if (!open) {
			setTitleInput("");
			setIsSubmitting(false);
		}
	}, [open]);

	const handleSubmit = async () => {
		if (!titleInput.trim() || isSubmitting) return;

		setIsSubmitting(true);

		try {
			const { title, tags } = parseTagsFromTitle(titleInput);

			if (!title) {
				setIsSubmitting(false);
				return;
			}

			// Create task with inbox status (default)
			await createTask({
				title,
				tags,
				priority: "medium",
				status: "inbox",
			});

			// Close modal and notify parent
			onOpenChange(false);
			onTaskCreated?.();
		} catch (error) {
			console.error("[QuickCaptureModal] Failed to create task:", error);
			setIsSubmitting(false);
		}
	};

	const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSubmit();
		} else if (e.key === "Escape") {
			e.preventDefault();
			onOpenChange(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-lg">
				<DialogHeader>
					<DialogTitle>Quick Capture</DialogTitle>
					<DialogDescription>
						Add a task to your inbox. Use #tags to organize.
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4">
					<div className="space-y-2">
						<Label htmlFor={titleId}>Task</Label>
						<Input
							id={titleId}
							value={titleInput}
							onChange={(e) => setTitleInput(e.target.value)}
							onKeyDown={handleKeyDown}
							placeholder="What needs to be done? #tag"
							autoFocus
							disabled={isSubmitting}
						/>
					</div>

					<p className="text-sm text-muted-foreground">
						Press{" "}
						<kbd className="px-1.5 py-0.5 bg-muted rounded text-xs">Enter</kbd>{" "}
						to save or{" "}
						<kbd className="px-1.5 py-0.5 bg-muted rounded text-xs">Esc</kbd> to
						cancel
					</p>
				</div>
			</DialogContent>
		</Dialog>
	);
}
