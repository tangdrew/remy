/**
 * ScheduleCard - Display schedule summary card
 */

import { format, formatDistanceToNow } from "date-fns";
import {
	Calendar,
	Clock,
	Loader2,
	MoreVertical,
	Pause,
	Play,
	PlayCircle,
	Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type {
	Schedule,
	ScheduleRun,
	ScheduleRunStatus,
} from "@/types/schedule";

interface ScheduleCardProps {
	schedule: Schedule;
	lastRun?: ScheduleRun;
	isRunning?: boolean;
	onClick: () => void;
	onToggleEnabled: () => void;
	onTrigger: () => void;
	onDelete: () => void;
}

export function ScheduleCard({
	schedule,
	lastRun,
	isRunning = false,
	onClick,
	onToggleEnabled,
	onTrigger,
	onDelete,
}: ScheduleCardProps) {
	// Derive status from enabled flag
	const status = schedule.enabled ? "active" : "paused";
	const statusColor = {
		active: "bg-green-500/10 text-green-500 border-green-500/20",
		paused: "bg-yellow-500/10 text-yellow-500 border-yellow-500/20",
	}[status];

	const runStatusColor: Record<ScheduleRunStatus, string> = {
		completed: "text-green-500",
		failed: "text-red-500",
		running: "text-blue-500",
		pending: "text-gray-500",
		cancelled: "text-gray-400",
	};

	return (
		<Card
			className="cursor-pointer hover:bg-accent/50 transition-colors"
			onClick={onClick}
		>
			<CardHeader className="pb-3">
				<div className="flex items-start justify-between">
					<div className="space-y-1">
						<CardTitle className="text-base">{schedule.name}</CardTitle>
						<CardDescription className="text-xs line-clamp-2">
							{schedule.prompt || "No description"}
						</CardDescription>
					</div>
					<DropdownMenu>
						<DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
							<Button variant="ghost" size="sm" className="h-8 w-8 p-0">
								<MoreVertical className="h-4 w-4" />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuItem
								onClick={(e) => {
									e.stopPropagation();
									onToggleEnabled();
								}}
							>
								{schedule.enabled ? (
									<>
										<Pause className="mr-2 h-4 w-4" />
										Pause
									</>
								) : (
									<>
										<Play className="mr-2 h-4 w-4" />
										Resume
									</>
								)}
							</DropdownMenuItem>
							<DropdownMenuItem
								onClick={(e) => {
									e.stopPropagation();
									onTrigger();
								}}
								disabled={isRunning}
							>
								{isRunning ? (
									<>
										<Loader2 className="mr-2 h-4 w-4 animate-spin" />
										Running...
									</>
								) : (
									<>
										<PlayCircle className="mr-2 h-4 w-4" />
										Run Now
									</>
								)}
							</DropdownMenuItem>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								onClick={(e) => {
									e.stopPropagation();
									onDelete();
								}}
								className="text-destructive"
							>
								<Trash2 className="mr-2 h-4 w-4" />
								Delete
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</CardHeader>
			<CardContent className="space-y-3">
				{/* Status Badge */}
				<div className="flex items-center gap-2">
					<Badge variant="outline" className={statusColor}>
						{status}
					</Badge>
					<span className="text-xs text-muted-foreground font-mono">
						{schedule.cron}
					</span>
				</div>

				{/* Schedule Info */}
				<div className="space-y-2 text-xs text-muted-foreground">
					{schedule.nextRunAt && (
						<div className="flex items-center gap-2">
							<Clock className="h-3.5 w-3.5" />
							<span>
								Next: {format(schedule.nextRunAt, "MMM d, h:mm a")}{" "}
								<span className="text-foreground/70">
									(
									{formatDistanceToNow(schedule.nextRunAt, { addSuffix: true })}
									)
								</span>
							</span>
						</div>
					)}
					{lastRun && (
						<div className="flex items-center gap-2">
							<Calendar className="h-3.5 w-3.5" />
							<span>Last: {format(lastRun.startedAt, "MMM d, h:mm a")}</span>
							<span className={runStatusColor[lastRun.status]}>
								• {lastRun.status}
							</span>
						</div>
					)}
				</div>

				{/* Prompt Preview */}
				{schedule.threadTitleTemplate && (
					<div className="pt-2 border-t">
						<p className="text-xs text-muted-foreground">Creates:</p>
						<p className="text-sm font-medium truncate">
							{schedule.threadTitleTemplate}
						</p>
					</div>
				)}
			</CardContent>
		</Card>
	);
}
