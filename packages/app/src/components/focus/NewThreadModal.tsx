/**
 * NewThreadModal - Create a new thread for a task
 */

import { useState } from "react";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

interface NewThreadModalProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onCreateThread: (title: string, initialPrompt?: string) => Promise<void>;
	taskTitle: string;
}

export function NewThreadModal({
	open,
	onOpenChange,
	onCreateThread,
	taskTitle,
}: NewThreadModalProps) {
	const [title, setTitle] = useState("");
	const [initialPrompt, setInitialPrompt] = useState("");
	const [isCreating, setIsCreating] = useState(false);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!title.trim()) return;

		setIsCreating(true);
		try {
			await onCreateThread(title.trim(), initialPrompt.trim() || undefined);
			setTitle("");
			setInitialPrompt("");
		} finally {
			setIsCreating(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>New Thread</DialogTitle>
				</DialogHeader>

				<form onSubmit={handleSubmit} className="space-y-4">
					<div className="space-y-2">
						<Label htmlFor="title">Thread Title</Label>
						<Input
							id="title"
							placeholder={`e.g., "Research options" for ${taskTitle}`}
							value={title}
							onChange={(e) => setTitle(e.target.value)}
							autoFocus
						/>
					</div>

					<div className="space-y-2">
						<Label htmlFor="prompt">Initial Message (optional)</Label>
						<Textarea
							id="prompt"
							placeholder="Start the conversation with the AI..."
							value={initialPrompt}
							onChange={(e) => setInitialPrompt(e.target.value)}
							rows={3}
						/>
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={!title.trim() || isCreating}>
							{isCreating ? "Creating..." : "Create Thread"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
