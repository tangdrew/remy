/**
 * ScheduleForm - Form for creating/editing schedules
 */

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Schedule } from "@/types/schedule";
import { CronBuilder } from "./CronBuilder";
import { TimezoneSelect } from "./TimezoneSelect";

interface ScheduleFormProps {
	schedule?: Schedule;
	onSave: (data: ScheduleFormData) => void;
	onCancel: () => void;
	onDelete?: () => void;
}

export interface ScheduleFormData {
	name: string;
	cron: string;
	prompt: string;
	timezone: string;
	enabled: boolean;
	threadTitleTemplate?: string;
}

export function ScheduleForm({
	schedule,
	onSave,
	onCancel,
	onDelete,
}: ScheduleFormProps) {
	const nameId = useId();
	const promptId = useId();
	const threadTitleId = useId();

	const [formData, setFormData] = useState<ScheduleFormData>({
		name: schedule?.name || "",
		cron: schedule?.cron || "0 9 * * *",
		prompt: schedule?.prompt || "",
		timezone: schedule?.timezone || "UTC",
		enabled: schedule?.enabled ?? true,
		threadTitleTemplate: schedule?.threadTitleTemplate || "",
	});

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		onSave(formData);
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-6">
			{/* Schedule Info */}
			<div className="space-y-4">
				<div className="space-y-2">
					<Label htmlFor={nameId}>Schedule Name</Label>
					<Input
						id={nameId}
						value={formData.name}
						onChange={(e) => setFormData({ ...formData, name: e.target.value })}
						placeholder="Daily standup reminder"
						required
					/>
				</div>

				<div className="space-y-2">
					<Label htmlFor={promptId}>Prompt</Label>
					<Textarea
						id={promptId}
						value={formData.prompt}
						onChange={(e) =>
							setFormData({ ...formData, prompt: e.target.value })
						}
						placeholder="Enter the instructions for the agent when this schedule runs..."
						rows={4}
						required
					/>
					<p className="text-xs text-muted-foreground">
						This prompt will be sent to the agent when the schedule runs.
					</p>
				</div>

				<div className="space-y-2">
					<Label htmlFor={threadTitleId}>
						Thread Title Template (optional)
					</Label>
					<Input
						id={threadTitleId}
						value={formData.threadTitleTemplate}
						onChange={(e) =>
							setFormData({ ...formData, threadTitleTemplate: e.target.value })
						}
						placeholder="Daily Standup - {{date}}"
					/>
					<p className="text-xs text-muted-foreground">
						Template for the thread title. Use {`{{date}}`} for current date.
					</p>
				</div>

				<div className="flex items-center justify-between">
					<div className="space-y-0.5">
						<Label>Enabled</Label>
						<p className="text-xs text-muted-foreground">
							Schedule will run when enabled
						</p>
					</div>
					<Switch
						checked={formData.enabled}
						onCheckedChange={(checked) =>
							setFormData({ ...formData, enabled: checked })
						}
					/>
				</div>
			</div>

			{/* Schedule Configuration */}
			<div className="space-y-4 pt-4 border-t">
				<h3 className="font-medium">Schedule</h3>

				<CronBuilder
					value={formData.cron}
					onChange={(value) => setFormData({ ...formData, cron: value })}
				/>

				<TimezoneSelect
					value={formData.timezone}
					onChange={(value) => setFormData({ ...formData, timezone: value })}
				/>
			</div>

			{/* Actions */}
			<div className="flex items-center justify-between pt-4 border-t">
				<div>
					{onDelete && (
						<Button type="button" variant="destructive" onClick={onDelete}>
							Delete Schedule
						</Button>
					)}
				</div>
				<div className="flex gap-2">
					<Button type="button" variant="outline" onClick={onCancel}>
						Cancel
					</Button>
					<Button type="submit">Save Schedule</Button>
				</div>
			</div>
		</form>
	);
}
