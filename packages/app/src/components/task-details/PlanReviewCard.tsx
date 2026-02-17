import {
	CheckCircle,
	Loader2,
	Sparkles,
	XCircle,
} from "lucide-react";
import { useState } from "react";
import { Markdown } from "@/components/chat/Markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { generateId, triggerRun } from "@/lib/hub-client";
import { getPlanMarkdown, parsePlanProgress } from "@/lib/plan-markdown";
import { cn } from "@/lib/utils";
import { mutators, useZero } from "@/store/zero";
import type { Thread } from "@/types/thread";

export interface PlanReviewCardProps {
	thread: Thread;
	onApprove: () => Promise<void>;
	onReject: () => Promise<void>;
	onViewThread?: () => void;
	className?: string;
}

export function PlanReviewCard({
	thread,
	onApprove,
	onReject,
	onViewThread,
	className,
}: PlanReviewCardProps) {
	const zero = useZero();
	const [isApproving, setIsApproving] = useState(false);
	const plan = thread.plan;

	if (!plan) {
		// Plan is still being generated
		return (
			<div className={cn("border rounded-lg p-4 bg-muted/30", className)}>
				<div className="flex items-center gap-3">
					<Loader2 className="h-5 w-5 text-primary animate-spin" />
					<div>
						<h3 className="font-medium text-sm">Generating plan...</h3>
						<p className="text-xs text-muted-foreground">
							AI is analyzing the task and creating an execution plan
						</p>
					</div>
				</div>
			</div>
		);
	}

	const planMarkdown = getPlanMarkdown(plan);
	const progress = parsePlanProgress(planMarkdown);

	return (
		<div
			className={cn(
				"border rounded-xl bg-card shadow-sm overflow-hidden transition-all hover:shadow-md",
				className,
			)}
		>
			{/* Header */}
			<div className="px-4 py-3 border-b flex items-center justify-between bg-muted/30">
				<div className="flex items-center gap-3">
					<div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
						<Sparkles className="h-4 w-4 text-primary" />
					</div>
					<div>
						<div className="flex items-center gap-2">
							<h3 className="font-medium text-sm">Proposed Plan</h3>
							{progress.total > 0 && (
								<Badge
									variant="outline"
									className="text-[10px] h-5 px-1.5"
								>
									{progress.total} steps
								</Badge>
							)}
						</div>
						<p className="text-xs text-muted-foreground">
							Generated from thread{" "}
							<span className="font-medium text-foreground">
								{thread.title}
							</span>
						</p>
					</div>
				</div>
				{onViewThread && (
					<Button
						variant="ghost"
						size="sm"
						onClick={onViewThread}
						className="text-xs h-7"
					>
						View Thread
					</Button>
				)}
			</div>

			{/* Plan as markdown */}
			<div className="px-4 py-3">
				<Markdown>{planMarkdown}</Markdown>
			</div>

			{/* Actions */}
			<div className="px-4 py-3 border-t bg-muted/10 flex items-center justify-end gap-2">
				<Button
					size="sm"
					variant="outline"
					onClick={onReject}
					className="h-8"
					disabled={isApproving}
				>
					<XCircle className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
					Reject
				</Button>
				<Button
					size="sm"
					onClick={handleApproveAndStart}
					className="h-8"
					disabled={isApproving}
				>
					{isApproving ? (
						<Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
					) : (
						<CheckCircle className="h-3.5 w-3.5 mr-1.5" />
					)}
					{isApproving ? "Starting..." : "Approve & Start"}
				</Button>
			</div>
		</div>
	);

	async function handleApproveAndStart() {
		if (isApproving) return;

		setIsApproving(true);
		try {
			await onApprove();

			const userMessageId = generateId("msg");
			const assistantMessageId = generateId("msg");
			const userPartId = generateId("part");
			const timestamp = Date.now();

			const userContent = "Execute the approved plan.";

			await zero.mutate(
				mutators.messages.send({
					threadId: thread.id,
					content: userContent,
					userMessageId,
					assistantMessageId,
					userPartId,
					timestamp,
				}),
			);

			await triggerRun(thread.id, {
				assistantMessageId,
				userMessageId,
				userPartId,
				userContent,
				timestamp,
			});
		} catch (error) {
			console.error("Failed to approve plan and trigger execution:", error);
		} finally {
			setIsApproving(false);
		}
	}
}
