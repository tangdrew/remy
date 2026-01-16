/**
 * OrchestratorTaskCard - Linear-style task card with drag support
 *
 * Matches Linear's clean card design:
 * - Task ID prefix
 * - Title
 * - Label pills at bottom
 * - Minimal, compact styling
 * - Draggable for kanban reordering
 */

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Circle, Loader2, AlertCircle, GripVertical, Bot } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AssignToAIModal } from "@/components/orchestrator/AssignToAIModal";
import type { TaskWithExecution } from "@/hooks/use-orchestrator-data";

interface OrchestratorTaskCardProps {
	task: TaskWithExecution;
	onClick?: () => void;
	isDragOverlay?: boolean;
}

const priorityConfig = {
	high: { label: "Urgent", className: "bg-red-500/20 text-red-600 dark:text-red-400" },
	medium: { label: "Medium", className: "bg-yellow-500/20 text-yellow-600 dark:text-yellow-400" },
	low: { label: "Low", className: "bg-green-500/20 text-green-600 dark:text-green-400" },
};

export function OrchestratorTaskCard({ task, onClick, isDragOverlay }: OrchestratorTaskCardProps) {
	const { threadCounts, threads } = task;
	const firstWaitingThread = threads.find((t) => t.status === "waiting");
	const taskIdShort = task.id.slice(0, 8).toUpperCase();
	const [showAssignModal, setShowAssignModal] = useState(false);

	// Find thread with plan
	const threadWithPlan = threads.find((t) => t.plan);
	const plan = threadWithPlan?.plan;
	
	// Count completed steps for progress
	const completedSteps = plan?.steps.filter((s) => s.status === "completed").length ?? 0;
	const totalSteps = plan?.steps.length ?? 0;
	
	// Check if any thread is in planning status
	const isPlanningStatus = threads.some((t) => t.status === "planning");

	const {
		attributes,
		listeners,
		setNodeRef,
		transform,
		transition,
		isDragging,
	} = useSortable({
		id: task.id,
		data: {
			type: "task",
			task,
		},
	});

	const style = {
		transform: CSS.Transform.toString(transform),
		transition,
	};

	return (
		<>
			<div
				ref={setNodeRef}
				style={style}
				className={cn(
					"group bg-card border border-border rounded-lg p-3 transition-all",
					onClick && "cursor-pointer hover:border-border/80 hover:bg-accent/50",
					isDragging && "opacity-50 shadow-lg ring-2 ring-primary/20",
					isDragOverlay && "shadow-xl ring-2 ring-primary/30 rotate-2",
				)}
				onClick={onClick}
			>
			{/* Task ID and status icon */}
			<div className="flex items-center gap-2 mb-1">
				{/* Drag handle */}
				<button
					type="button"
					className="touch-none cursor-grab active:cursor-grabbing p-0.5 -ml-1 hover:bg-muted rounded opacity-0 group-hover:opacity-100 transition-opacity"
					{...attributes}
					{...listeners}
					onClick={(e) => e.stopPropagation()}
				>
					<GripVertical className="h-3.5 w-3.5 text-muted-foreground" />
				</button>
				{task.executionState === "active" ? (
					<Loader2 className="h-3.5 w-3.5 text-yellow-500 animate-spin" />
				) : task.executionState === "blocked" ? (
					<AlertCircle className="h-3.5 w-3.5 text-blue-500" />
				) : (
					<Circle className="h-3.5 w-3.5 text-muted-foreground" />
				)}
				<span className="text-xs text-muted-foreground font-mono">
					TSK-{taskIdShort}
				</span>
			</div>

			{/* Title */}
			<h3 className="text-sm font-medium text-foreground leading-snug mb-2 line-clamp-2">
				{task.title}
			</h3>

			{/* Waiting thread preview - subtle */}
			{firstWaitingThread && firstWaitingThread.waitingReason && (
				<p className="text-xs text-muted-foreground mb-2 line-clamp-1 italic">
					"{firstWaitingThread.waitingReason}"
				</p>
			)}

			{/* Labels row */}
			<div className="flex items-center gap-1.5 flex-wrap">
				{/* Planning status badge */}
				{isPlanningStatus && (
					<Badge variant="outline" className="h-5 text-[10px] bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20">
						Plan ready
					</Badge>
				)}
				
				{/* Confidence badge - only show when thread has plan and is active */}
				{plan && threadCounts.active > 0 && (
					<Badge 
						variant="outline" 
						className={cn(
							"h-5 text-[10px]",
							plan.confidence === "high" && "bg-green-500/10 text-green-700 dark:text-green-400 border-green-500/20",
							plan.confidence === "medium" && "bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 border-yellow-500/20",
							plan.confidence === "low" && "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20",
						)}
					>
						{plan.confidence} confidence
					</Badge>
				)}
				
				{/* Progress badge - only show when thread has plan and is active */}
				{plan && threadCounts.active > 0 && totalSteps > 0 && (
					<Badge variant="outline" className="h-5 text-[10px] bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20">
						{completedSteps}/{totalSteps}
					</Badge>
				)}
				
				{/* Thread activity indicators */}
				{threadCounts.active > 0 && (
					<span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-yellow-500/20 text-yellow-600 dark:text-yellow-400">
						<span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
						{threadCounts.active} running
					</span>
				)}
				{threadCounts.waiting > 0 && (
					<span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-500/20 text-blue-600 dark:text-blue-400">
						{threadCounts.waiting} waiting
					</span>
				)}

				{/* Priority label */}
				{task.priority === "high" && (
					<span className={cn(
						"px-1.5 py-0.5 rounded text-[10px] font-medium",
						priorityConfig[task.priority].className
					)}>
						{priorityConfig[task.priority].label}
					</span>
				)}

				{/* Tags */}
				{task.tags.slice(0, 2).map((tag) => (
					<span
						key={tag}
						className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-500/20 text-purple-600 dark:text-purple-400"
					>
						{tag}
					</span>
				))}

				{/* Due date if present */}
				{task.dueDate && (
					<span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground">
						Due {task.dueDate.toLocaleDateString("en-US", { month: "short", day: "numeric" })}
					</span>
				)}
			</div>

			{/* Assign to AI button - shown on hover */}
			<div className="mt-2 pt-2 border-t border-border opacity-0 group-hover:opacity-100 transition-opacity">
				<Button
					variant="ghost"
					size="sm"
					className="w-full justify-start h-7 text-xs"
					onClick={(e) => {
						e.stopPropagation();
						setShowAssignModal(true);
					}}
				>
					<Bot className="h-3.5 w-3.5 mr-1.5" />
					Assign to AI
				</Button>
			</div>
		</div>

		<AssignToAIModal
			task={task}
			open={showAssignModal}
			onOpenChange={setShowAssignModal}
		/>
		</>
	);
}
