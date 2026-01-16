/**
 * ExecutionProgress - Shows real-time progress when thread is in "active" state with a plan
 *
 * Displays:
 * - Plan steps with status indicators (completed, running, pending, failed)
 * - Current activity text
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
	X,
	XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Thread, ThreadPlan } from "@/types/thread";

interface ExecutionProgressProps {
	thread: Thread & { plan: ThreadPlan };
	taskId: string;
	onPause: () => void;
	onTakeOver: () => void;
	onCancel: () => void;
}

function getStepIcon(status: "pending" | "running" | "completed" | "failed") {
	switch (status) {
		case "completed":
			return <Check className="h-4 w-4 text-green-600 dark:text-green-400" />;
		case "running":
			return (
				<Loader2 className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin" />
			);
		case "pending":
			return <Circle className="h-4 w-4 text-muted-foreground" />;
		case "failed":
			return <X className="h-4 w-4 text-red-600 dark:text-red-400" />;
	}
}

function getProgressCounts(plan: ThreadPlan) {
	const total = plan.steps.length;
	const completed = plan.steps.filter((s) => s.status === "completed").length;
	const running = plan.steps.filter((s) => s.status === "running").length;
	const failed = plan.steps.filter((s) => s.status === "failed").length;

	return { total, completed, running, failed };
}

export function ExecutionProgress({
	thread,
	taskId,
	onPause,
	onTakeOver,
	onCancel,
}: ExecutionProgressProps) {
	const navigate = useNavigate();
	const { plan } = thread;
	const { total, completed, running, failed } = getProgressCounts(plan);

	// Find the currently running step for "current activity" display
	const currentStep = plan.steps.find((s) => s.status === "running");

	const handleViewDetails = () => {
		navigate({ to: "/tasks/$taskId", params: { taskId } });
	};

	return (
		<Card className="p-4">
			{/* Header with progress badge */}
			<div className="flex items-center justify-between mb-4">
				<div className="flex items-center gap-2">
					<h3 className="text-sm font-medium">Execution Progress</h3>
					{failed > 0 ? (
						<Badge variant="destructive" className="text-xs">
							{failed} Failed
						</Badge>
					) : (
						<Badge variant="secondary" className="text-xs">
							Running {completed + running}/{total}
						</Badge>
					)}
				</div>
				<Badge
					variant="outline"
					className={cn(
						"text-xs font-medium",
						plan.confidence === "high" &&
							"border-green-500/50 text-green-600 dark:text-green-400",
						plan.confidence === "medium" &&
							"border-yellow-500/50 text-yellow-600 dark:text-yellow-400",
						plan.confidence === "low" &&
							"border-red-500/50 text-red-600 dark:text-red-400",
					)}
				>
					{plan.confidence} confidence
				</Badge>
			</div>

			{/* Current activity */}
			{currentStep && (
				<div className="mb-4 p-3 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 rounded-lg">
					<p className="text-xs text-muted-foreground mb-1">Current Activity</p>
					<p className="text-sm font-medium text-blue-900 dark:text-blue-100">
						{currentStep.title}
					</p>
					{currentStep.description && (
						<p className="text-xs text-blue-700 dark:text-blue-300 mt-1">
							{currentStep.description}
						</p>
					)}
				</div>
			)}

			{/* Plan steps */}
			<div className="space-y-2 mb-4">
				{plan.steps.map((step) => (
					<div
						key={step.id}
						className={cn(
							"flex items-start gap-3 p-2 rounded-lg transition-colors",
							step.status === "running" && "bg-accent/50",
							step.status === "failed" && "bg-destructive/10",
						)}
					>
						<div className="mt-0.5">{getStepIcon(step.status)}</div>
						<div className="flex-1 min-w-0">
							<p
								className={cn(
									"text-sm font-medium",
									step.status === "completed" &&
										"text-muted-foreground line-through",
									step.status === "failed" && "text-destructive",
								)}
							>
								{step.title}
							</p>
							{step.description && (
								<p className="text-xs text-muted-foreground mt-0.5">
									{step.description}
								</p>
							)}
						</div>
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
