/**
 * ScheduleCard - Display card for a schedule
 *
 * Shows:
 * - Name
 * - Cron expression
 * - Next run time
 * - Last run time
 * - Enabled status with toggle
 * - Edit/Delete actions
 */

import type { Schedule } from "@remy/core";
import { Calendar, Clock, Edit, Play, Trash2 } from "lucide-react";
import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardAction,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

interface ScheduleCardProps {
	schedule: Schedule;
	onToggleEnabled: (id: string, enabled: boolean) => void;
	onEdit: (schedule: Schedule) => void;
	onDelete: (schedule: Schedule) => void;
	onRunNow: (schedule: Schedule) => void;
	isRunning?: boolean;
}

export function ScheduleCard({
	schedule,
	onToggleEnabled,
	onEdit,
	onDelete,
	onRunNow,
	isRunning = false,
}: ScheduleCardProps) {
	const enabledId = useId();

	const formatDateTime = (date: Date | null): string => {
		if (!date) return "Never";
		return new Date(date).toLocaleString();
	};

	return (
		<Card>
			<CardHeader>
				<div className="flex items-start justify-between">
					<div className="flex-1 min-w-0">
						<CardTitle className="flex items-center gap-2">
							{schedule.name}
							<Badge variant={schedule.enabled ? "default" : "secondary"}>
								{schedule.enabled ? "Enabled" : "Disabled"}
							</Badge>
						</CardTitle>
						<CardDescription className="font-mono text-xs mt-1">
							{schedule.type === "recurring" ? schedule.cron : new Date(schedule.runAt).toLocaleString()}
						</CardDescription>
					</div>
					<CardAction>
						<div className="flex gap-1">
							<Button
								variant="ghost"
								size="sm"
								onClick={() => onRunNow(schedule)}
								disabled={isRunning}
								title="Run now"
							>
								<Play className={`h-4 w-4 ${isRunning ? "animate-pulse" : ""}`} />
							</Button>
							<Button
								variant="ghost"
								size="sm"
								onClick={() => onEdit(schedule)}
								title="Edit schedule"
							>
								<Edit className="h-4 w-4" />
							</Button>
							<Button
								variant="ghost"
								size="sm"
								onClick={() => onDelete(schedule)}
								title="Delete schedule"
							>
								<Trash2 className="h-4 w-4" />
							</Button>
						</div>
					</CardAction>
				</div>
			</CardHeader>
			<CardContent className="space-y-4">
				{/* Prompt Preview */}
				<div>
					<p className="text-muted-foreground text-sm line-clamp-2">
						{schedule.prompt}
					</p>
				</div>

				{/* Run Times */}
				<div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
					<div className="flex items-center gap-2">
						<Clock className="text-muted-foreground h-4 w-4" />
						<div>
							<p className="text-muted-foreground text-xs">Next run</p>
							<p className="font-medium">
								{formatDateTime(schedule.nextRunAt)}
							</p>
						</div>
					</div>
					<div className="flex items-center gap-2">
						<Calendar className="text-muted-foreground h-4 w-4" />
						<div>
							<p className="text-muted-foreground text-xs">Last run</p>
							<p className="font-medium">
								{formatDateTime(schedule.lastRunAt)}
							</p>
						</div>
					</div>
				</div>

				{/* Additional Info */}
				{(schedule.threadTitleTemplate || schedule.allowedTools.length > 0) && (
					<div className="text-xs space-y-1 pt-2 border-t">
						{schedule.threadTitleTemplate && (
							<p className="text-muted-foreground">
								<span className="font-medium">Title template:</span>{" "}
								{schedule.threadTitleTemplate}
							</p>
						)}
						{schedule.allowedTools.length > 0 && (
							<p className="text-muted-foreground">
								<span className="font-medium">Allowed tools:</span>{" "}
								{schedule.allowedTools.join(", ")}
							</p>
						)}
					</div>
				)}

				{/* Enable/Disable Toggle */}
				<div className="flex items-center gap-2 pt-2 border-t">
					<Switch
						id={enabledId}
						checked={schedule.enabled}
						onCheckedChange={(checked) => onToggleEnabled(schedule.id, checked)}
					/>
					<Label htmlFor={enabledId} className="cursor-pointer text-sm">
						{schedule.enabled ? "Schedule is active" : "Schedule is disabled"}
					</Label>
				</div>
			</CardContent>
		</Card>
	);
}
