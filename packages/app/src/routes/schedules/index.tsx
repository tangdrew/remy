/**
 * Schedules route - Task scheduling and automation interface
 *
 * Following patterns from tasks/habits routes:
 * - ssr: false since Zero doesn't support SSR
 * - loader preloads data using context.zero.run()
 * - Same query used in loader and component for instant navigation
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import {
	ScheduleForm,
	type ScheduleFormData,
} from "@/components/schedules/ScheduleForm";
import { ScheduleList } from "@/components/schedules/ScheduleList";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useSchedules } from "@/hooks";
import { queries } from "@/store/zero";
import type { Schedule } from "@/types/schedule";

export const Route = createFileRoute("/schedules/")({
	component: SchedulesPage,
	// Zero doesn't support SSR - disable it for this route
	ssr: false,
	// Preload schedule data when this route is about to be visited
	loader: async ({ context }) => {
		// Preload schedules and recent runs
		// Guard against Zero not being initialized yet (first render before ZeroInit runs)
		context.zero?.run(queries.schedules.all());
		context.zero?.run(queries.scheduleRuns.recent());
	},
});

function SchedulesPage() {
	const navigate = useNavigate();
	const {
		schedules,
		runs,
		runningSchedules,
		createSchedule,
		deleteSchedule,
		toggleEnabled,
		triggerSchedule,
	} = useSchedules();
	const [isNewDialogOpen, setIsNewDialogOpen] = useState(false);

	const handleNewSchedule = () => {
		setIsNewDialogOpen(true);
	};

	const handleCreateSchedule = async (data: ScheduleFormData) => {
		try {
			await createSchedule({
				name: data.name,
				cron: data.cron,
				prompt: data.prompt,
				timezone: data.timezone,
				enabled: data.enabled,
				threadTitleTemplate: data.threadTitleTemplate,
			});
			setIsNewDialogOpen(false);
		} catch (error) {
			console.error("Failed to create schedule:", error);
		}
	};

	const handleScheduleClick = (schedule: Schedule) => {
		navigate({
			to: "/schedules/$scheduleId",
			params: { scheduleId: schedule.id },
		});
	};

	const handleToggleEnabled = async (scheduleId: string) => {
		try {
			await toggleEnabled(scheduleId);
		} catch (error) {
			console.error("Failed to toggle schedule:", error);
		}
	};

	const handleDeleteSchedule = async (scheduleId: string) => {
		try {
			await deleteSchedule(scheduleId);
		} catch (error) {
			console.error("Failed to delete schedule:", error);
		}
	};

	const handleTriggerSchedule = async (scheduleId: string) => {
		try {
			await triggerSchedule(scheduleId);
		} catch (error) {
			console.error("Failed to trigger schedule:", error);
		}
	};

	return (
		<div className="container mx-auto py-4 px-4 space-y-4 max-w-6xl">
			{/* Header */}
			<div className="flex items-center justify-between">
				<div className="flex items-center gap-2">
					<h1 className="text-lg font-medium tracking-tight">Schedules</h1>
					<span className="text-muted-foreground text-sm">/</span>
					<p className="text-sm text-muted-foreground">Task Automation</p>
				</div>
				<div className="flex items-center gap-2">
					<Button onClick={handleNewSchedule} size="sm" className="h-8">
						<Plus className="mr-1.5 h-3.5 w-3.5" />
						New Schedule
					</Button>
				</div>
			</div>

			{/* Main Content */}
			<ScheduleList
				schedules={schedules}
				runs={runs}
				runningSchedules={runningSchedules}
				onScheduleClick={handleScheduleClick}
				onToggleEnabled={handleToggleEnabled}
				onTrigger={handleTriggerSchedule}
				onDelete={handleDeleteSchedule}
			/>

			{/* New Schedule Dialog */}
			<Dialog open={isNewDialogOpen} onOpenChange={setIsNewDialogOpen}>
				<DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>Create New Schedule</DialogTitle>
					</DialogHeader>
					<ScheduleForm
						onSave={handleCreateSchedule}
						onCancel={() => setIsNewDialogOpen(false)}
					/>
				</DialogContent>
			</Dialog>
		</div>
	);
}
