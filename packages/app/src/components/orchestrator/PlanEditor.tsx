/**
 * PlanEditor - Modal for editing AI's proposed execution plan as markdown
 */

import { useState } from "react";
import { Markdown } from "@/components/chat/Markdown";
import type { MarkdownPlan, PlanData } from "@/types/thread";
import { getPlanMarkdown } from "@/lib/plan-markdown";
import { Button } from "../ui/button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../ui/dialog";
import { Textarea } from "../ui/textarea";

interface PlanEditorProps {
	plan: PlanData;
	onSave: (plan: MarkdownPlan) => void;
	onCancel: () => void;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function PlanEditor({
	plan,
	onSave,
	onCancel,
	open,
	onOpenChange,
}: PlanEditorProps) {
	const [markdown, setMarkdown] = useState(() => getPlanMarkdown(plan));
	const [showPreview, setShowPreview] = useState(false);

	const handleSave = () => {
		onSave({ markdown });
		onOpenChange(false);
	};

	const handleCancel = () => {
		setMarkdown(getPlanMarkdown(plan));
		onCancel();
		onOpenChange(false);
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
				<DialogHeader>
					<div className="flex items-center justify-between">
						<DialogTitle>Edit Execution Plan</DialogTitle>
						<Button
							variant="ghost"
							size="sm"
							onClick={() => setShowPreview(!showPreview)}
						>
							{showPreview ? "Edit" : "Preview"}
						</Button>
					</div>
				</DialogHeader>

				{showPreview ? (
					<div className="rounded-lg border p-4 min-h-[200px]">
						<Markdown>{markdown}</Markdown>
					</div>
				) : (
					<Textarea
						value={markdown}
						onChange={(e) => setMarkdown(e.target.value)}
						placeholder="- [ ] First step&#10;- [ ] Second step&#10;- [ ] Third step"
						className="min-h-[200px] font-mono text-sm"
						rows={12}
					/>
				)}

				<DialogFooter>
					<Button variant="outline" onClick={handleCancel}>
						Cancel
					</Button>
					<Button onClick={handleSave}>Save Plan</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
