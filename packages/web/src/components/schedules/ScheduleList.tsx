/**
 * ScheduleList - List view of all schedules
 *
 * Displays:
 * - All schedules in a grid layout
 * - Loading and error states
 * - Empty state with create button
 */

import type { CreateScheduleInput, Schedule } from "@remy/core";
import { Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useSchedules } from "@/hooks/useSchedules";
import { ScheduleDeleteConfirm } from "./ScheduleDeleteConfirm";
import { ScheduleForm } from "./ScheduleForm";
import { ScheduleListItem } from "./ScheduleListItem";

export function ScheduleList() {
	const {
		schedules,
		loading,
		error,
		runningSchedules,
		createNewSchedule,
		updateScheduleById,
		deleteScheduleById,
		runScheduleNow,
	} = useSchedules();

	const [showCreateDialog, setShowCreateDialog] = useState(false);
	const [editingSchedule, setEditingSchedule] = useState<Schedule | null>(null);
	const [deletingSchedule, setDeletingSchedule] = useState<Schedule | null>(
		null,
	);

	const handleCreate = async (data: CreateScheduleInput) => {
		const result = await createNewSchedule(data);
		if (result) {
			setShowCreateDialog(false);
		}
	};

	const handleUpdate = async (data: CreateScheduleInput) => {
		if (!editingSchedule) return;

		const result = await updateScheduleById(editingSchedule.id, data);
		if (result) {
			setEditingSchedule(null);
		}
	};

	const handleDelete = async () => {
		if (!deletingSchedule) return;

		const result = await deleteScheduleById(deletingSchedule.id);
		if (result) {
			setDeletingSchedule(null);
		}
	};

	const handleToggleEnabled = async (id: string, enabled: boolean) => {
		await updateScheduleById(id, { enabled });
	};

	const handleRunNow = async (schedule: Schedule) => {
		const success = await runScheduleNow(schedule.id);
		if (success) {
			toast.success(`Schedule "${schedule.name}" triggered`, {
				description: "The schedule is now running.",
			});
		} else {
			toast.error(`Failed to trigger "${schedule.name}"`, {
				description: "Check the console for details.",
			});
		}
	};

	// Loading state
	if (loading) {
		return (
			<div className="flex items-center justify-center h-64">
				<p className="text-muted-foreground">Loading schedules...</p>
			</div>
		);
	}

	// Error state
	if (error) {
		return (
			<div className="flex items-center justify-center h-64">
				<p className="text-destructive">Error: {error}</p>
			</div>
		);
	}

	// Mock data for UI testing if empty
	const displaySchedules = schedules.length > 0 ? schedules : [
		{
			id: "1",
			name: "Daily Digest",
			execution: "agent",
			prompt: "Summarize the news for me every morning with a focus on tech and science.",
			threadTitleTemplate: null,
			cron: "0 8 * * *",
			type: "recurring",
			enabled: true,
			timezone: "UTC",
			lastRunAt: new Date(Date.now() - 1000 * 60 * 60 * 2), // 2 hours ago
			nextRunAt: new Date(Date.now() + 1000 * 60 * 60 * 22), // in 22 hours
			createdAt: new Date(),
			allowedTools: [],
			maxRetries: 3,
			retryEnabled: true,
			retryDelayMs: 1000,
			retryBackoffMultiplier: 2,
		} as Schedule,
		{
			id: "2",
			name: "Weekly Report with a very long title that might overflow on mobile screens",
			execution: "agent",
			prompt: "Generate a weekly report of my tasks and calendar events. Make sure to include all the details about what I did and what I need to do next week.",
			threadTitleTemplate: null,
			cron: "0 9 * * 1",
			type: "recurring",
			enabled: false,
			timezone: "UTC",
			lastRunAt: null,
			nextRunAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 3), // in 3 days
			createdAt: new Date(),
			allowedTools: [],
			maxRetries: 0,
			retryEnabled: false,
			retryDelayMs: 0,
			retryBackoffMultiplier: 0,
		} as Schedule,
	];

	// Empty state (disabled for UI testing)
	if (false && schedules.length === 0) {
		return (
			<div className="flex flex-col items-center justify-center h-64 gap-4">
				<div className="text-center">
					<p className="text-muted-foreground text-lg font-medium">
						No schedules yet
					</p>
					<p className="text-muted-foreground text-sm">
						Create your first schedule to automate tasks
					</p>
				</div>
				<Button onClick={() => setShowCreateDialog(true)}>
					<Plus className="h-4 w-4 mr-2" />
					Create Schedule
				</Button>

				{/* Create Dialog */}
				<Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
					<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
						<DialogHeader>
							<DialogTitle>Create Schedule</DialogTitle>
						</DialogHeader>
						<ScheduleForm
							onSubmit={handleCreate}
							onCancel={() => setShowCreateDialog(false)}
						/>
					</DialogContent>
				</Dialog>
			</div>
		);
	}

	// Calculate summary stats
	const enabledCount = displaySchedules.filter((s) => s.enabled).length;
	const totalCount = displaySchedules.length;

	return (
		<div className="space-y-4">
			{/* Header with Create Button */}
			<div className="flex items-center justify-between">
				<div>
					<h2 className="text-2xl font-bold">Schedules</h2>
					<p className="text-sm text-muted-foreground mt-1">
						{enabledCount} of {totalCount} schedule{totalCount !== 1 ? "s" : ""}{" "}
						enabled
					</p>
				</div>
				<Button onClick={() => setShowCreateDialog(true)}>
					<Plus className="h-4 w-4 mr-2" />
					Create Schedule
				</Button>
			</div>

			{/* Schedule List */}
			<div className="border rounded-md overflow-hidden bg-background">
				<table className="w-full text-sm">
					<thead>
						<tr className="border-b bg-muted/30 text-[10px] sm:text-xs font-medium text-muted-foreground uppercase tracking-wider text-left">
							<th className="py-2 px-3 sm:px-4 w-10 font-medium">State</th>
							<th className="py-2 px-3 sm:px-4 font-medium">Details</th>
							<th className="hidden sm:table-cell py-2 px-3 sm:px-4 font-medium w-28 lg:w-32">
								Schedule
							</th>
							<th className="hidden md:table-cell py-2 px-3 sm:px-4 font-medium w-24 lg:w-32">
								Last Run
							</th>
							<th className="hidden lg:table-cell py-2 px-3 sm:px-4 font-medium w-24 lg:w-32">
								Next Run
							</th>
							<th className="py-2 px-3 sm:px-4 w-10 font-medium text-right"></th>
						</tr>
					</thead>
					<tbody className="divide-y">
						{displaySchedules.map((schedule) => (
							<ScheduleListItem
								key={schedule.id}
								schedule={schedule}
								onToggleEnabled={handleToggleEnabled}
								onEdit={setEditingSchedule}
								onDelete={setDeletingSchedule}
								onRunNow={handleRunNow}
								isRunning={runningSchedules.has(schedule.id)}
							/>
						))}
					</tbody>
				</table>
			</div>

			{/* Create Dialog */}
			<Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
				<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>Create Schedule</DialogTitle>
					</DialogHeader>
					<ScheduleForm
						onSubmit={handleCreate}
						onCancel={() => setShowCreateDialog(false)}
					/>
				</DialogContent>
			</Dialog>

			{/* Edit Dialog */}
			<Dialog
				open={!!editingSchedule}
				onOpenChange={(open) => !open && setEditingSchedule(null)}
			>
				<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>Edit Schedule</DialogTitle>
					</DialogHeader>
					{editingSchedule && (
						<ScheduleForm
							schedule={editingSchedule}
							onSubmit={handleUpdate}
							onCancel={() => setEditingSchedule(null)}
						/>
					)}
				</DialogContent>
			</Dialog>

			{/* Delete Confirmation */}
			{deletingSchedule && (
				<ScheduleDeleteConfirm
					open={!!deletingSchedule}
					scheduleName={deletingSchedule.name}
					onOpenChange={(open) => !open && setDeletingSchedule(null)}
					onConfirm={handleDelete}
				/>
			)}
		</div>
	);
}
