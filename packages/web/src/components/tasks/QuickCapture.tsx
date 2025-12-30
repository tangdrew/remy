/**
 * QuickCapture - Modal for quickly creating tasks
 * 
 * Features:
 * - Cmd+K keyboard shortcut to open
 * - Title field (required)
 * - Priority pills: None(0), Low(1), Medium(2), High(3)
 * - Optional due date picker
 * - Auto-focus on open
 * - Creates task with status:'inbox', source:'web'
 */

import { useState, useEffect, useRef, useId } from "react";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { createTask } from "@/lib/hub-client";

const PRIORITY_OPTIONS = [
	{ value: 0, label: "None", color: "bg-gray-100 text-gray-700 hover:bg-gray-200" },
	{ value: 1, label: "Low", color: "bg-blue-100 text-blue-700 hover:bg-blue-200" },
	{ value: 2, label: "Medium", color: "bg-yellow-100 text-yellow-700 hover:bg-yellow-200" },
	{ value: 3, label: "High", color: "bg-red-100 text-red-700 hover:bg-red-200" },
] as const;

interface QuickCaptureProps {
	/** Callback when task is created */
	onTaskCreated?: () => void;
}

export function QuickCapture({ onTaskCreated }: QuickCaptureProps) {
	const [open, setOpen] = useState(false);
	const [title, setTitle] = useState("");
	const [priority, setPriority] = useState(0);
	const [dueDate, setDueDate] = useState("");
	const [isSubmitting, setIsSubmitting] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const titleId = useId();
	const dueDateId = useId();

	// Cmd+K keyboard shortcut
	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			if ((e.metaKey || e.ctrlKey) && e.key === "k") {
				e.preventDefault();
				setOpen(true);
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, []);

	// Auto-focus on open
	useEffect(() => {
		if (open && inputRef.current) {
			// Small delay to ensure dialog is fully rendered
			setTimeout(() => {
				inputRef.current?.focus();
			}, 100);
		}
	}, [open]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();

		if (!title.trim()) {
			return;
		}

		setIsSubmitting(true);
		try {
			await createTask({
				title: title.trim(),
				status: "inbox",
				source: "web",
				priority,
				dueAt: dueDate ? new Date(dueDate) : undefined,
			});

			// Reset form
			setTitle("");
			setPriority(0);
			setDueDate("");
			setOpen(false);

			// Notify parent
			onTaskCreated?.();
		} catch (error) {
			console.error("Failed to create task:", error);
			// TODO: Show error toast
		} finally {
			setIsSubmitting(false);
		}
	};

	const handleOpenChange = (newOpen: boolean) => {
		setOpen(newOpen);
		if (!newOpen) {
			// Reset form when closing
			setTitle("");
			setPriority(0);
			setDueDate("");
		}
	};

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent className="sm:max-w-[500px]">
				<DialogHeader>
					<DialogTitle>Quick Capture</DialogTitle>
				</DialogHeader>

				<form onSubmit={handleSubmit} className="space-y-4">
					{/* Title field */}
					<div>
						<label htmlFor={titleId} className="text-sm font-medium block mb-2">
							Task
						</label>
						<Input
							ref={inputRef}
							id={titleId}
							type="text"
							placeholder="What needs to be done?"
							value={title}
							onChange={(e) => setTitle(e.target.value)}
							disabled={isSubmitting}
							required
						/>
					</div>

					{/* Priority pills */}
					<fieldset>
						<legend className="text-sm font-medium block mb-2">
							Priority
						</legend>
						<div className="flex gap-2">
							{PRIORITY_OPTIONS.map((option) => (
								<button
									key={option.value}
									type="button"
									onClick={() => setPriority(option.value)}
									disabled={isSubmitting}
									aria-pressed={priority === option.value}
									className={`
										px-3 py-1.5 rounded-md text-sm font-medium transition-colors
										${priority === option.value 
											? option.color + " ring-2 ring-offset-1 ring-current" 
											: option.color + " opacity-60"
										}
									`}
								>
									{option.label}
								</button>
							))}
						</div>
					</fieldset>

					{/* Due date */}
					<div>
						<label htmlFor={dueDateId} className="text-sm font-medium block mb-2">
							Due Date (optional)
						</label>
						<Input
							id={dueDateId}
							type="date"
							value={dueDate}
							onChange={(e) => setDueDate(e.target.value)}
							disabled={isSubmitting}
						/>
					</div>

					{/* Actions */}
					<div className="flex justify-end gap-2 pt-2">
						<Button
							type="button"
							variant="outline"
							onClick={() => setOpen(false)}
							disabled={isSubmitting}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							disabled={!title.trim() || isSubmitting}
						>
							{isSubmitting ? "Creating..." : "Create Task"}
						</Button>
					</div>
				</form>

				{/* Hint */}
				<p className="text-xs text-muted-foreground text-center pt-2 border-t">
					Press <kbd className="px-1.5 py-0.5 bg-muted rounded text-xs">Cmd+K</kbd> anywhere to open
				</p>
			</DialogContent>
		</Dialog>
	);
}
