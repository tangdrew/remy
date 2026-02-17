/**
 * ExecutionProgress - Shows real-time progress when thread is in "active" state with a plan
 *
 * Displays:
 * - Parsed checkbox items with checked/unchecked icons
 * - Current activity = first unchecked item
 * - Progress fraction (e.g., "Running 2/5")
 * - Action buttons: View Details, Pause, Take Over, Cancel
 */

import { useNavigate } from "@tanstack/react-router";
import {
	Check,
	Circle,
	Eye,
	Loader2,
	Pause,
	UserRoundCog,
	XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getPlanMarkdown, parsePlanProgress } from "@/lib/plan-markdown";
import { cn } from "@/lib/utils";
import type { PlanData, Thread } from "@/types/thread";

interface ExecutionProgressProps {
	thread: Thread & { plan: PlanData };
	taskId: string;
	onPause: () => void;
	onTakeOver: () => void;
	onCancel: () => void;
}

export function ExecutionProgress({
	thread,
	taskId,
	onPause,
	onTakeOver,
	onCancel,
}: ExecutionProgressProps) {
	const navigate = useNavigate();
	const planMarkdown = getPlanMarkdown(thread.plan);
	const { total, completed, items } = parsePlanProgress(planMarkdown);

	// First unchecked item is the "current activity"
	const currentItem = items.find((item) => !item.checked);

	const handleViewDetails = () => {
		navigate({ to: "/tasks/$taskId", params: { taskId } });
	};

	return (
		<Card className="p-4">
			{/* Header with progress badge */}
			<div className="flex items-center justify-between mb-4">
				<div className="flex items-center gap-2">
					<h3 className="text-sm font-medium">Execution Progress</h3>
					<Badge variant="secondary" className="text-xs">
						{completed}/{total} complete
					</Badge>
				</div>
			</div>

			{/* Current activity */}
			{currentItem && (
				<div className="mb-4 p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg">
					<p className="text-xs text-muted-foreground mb-1">Current Activity</p>
					<p className="text-sm font-medium text-blue-900 dark:text-blue-100">
						{currentItem.text}
					</p>
				</div>
			)}

			{/* Plan items */}
			<div className="space-y-2 mb-4">
				{items.map((item, index) => (
					<div
						key={index}
						className={cn(
							"flex items-start gap-3 p-2 rounded-lg transition-colors",
							!item.checked && item === currentItem && "bg-accent/50",
						)}
					>
						<div className="mt-0.5">
							{item.checked ? (
								<Check className="h-4 w-4 text-green-600 dark:text-green-400" />
							) : item === currentItem ? (
								<Loader2 className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
							) : (
								<Circle className="h-4 w-4 text-muted-foreground" />
							)}
						</div>
						<p
							className={cn(
								"text-sm font-medium flex-1 min-w-0",
								item.checked && "text-muted-foreground line-through",
							)}
						>
							{item.text}
						</p>
					</div>
				))}
			</div>

			{/* Actions */}
			<div className="flex items-center gap-2 pt-3 border-t">
				<Button
					variant="outline"
					size="sm"
					onClick={handleViewDetails}
					className="flex items-center gap-1.5"
				>
					<Eye className="h-3.5 w-3.5" />
					View Details
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={onPause}
					className="flex items-center gap-1.5"
				>
					<Pause className="h-3.5 w-3.5" />
					Pause
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={onTakeOver}
					className="flex items-center gap-1.5"
				>
					<UserRoundCog className="h-3.5 w-3.5" />
					Take Over
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={onCancel}
					className="flex items-center gap-1.5 text-destructive hover:text-destructive ml-auto"
				>
					<XCircle className="h-3.5 w-3.5" />
					Cancel
				</Button>
			</div>
		</Card>
	);
}
