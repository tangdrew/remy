/**
 * ScheduleForm - Create/edit form for schedules
 *
 * Provides form inputs for:
 * - Name
 * - Cron expression (with CronExpressionHelper)
 * - Prompt
 * - Thread title template (optional)
 * - Allowed tools (optional)
 * - Enabled status
 */

import type { CreateScheduleInput, Schedule } from "@remy/core";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CronExpressionHelper } from "./CronExpressionHelper";

interface ScheduleFormProps {
	schedule?: Schedule;
	onSubmit: (data: CreateScheduleInput) => Promise<void>;
	onCancel: () => void;
}

export function ScheduleForm({
	schedule,
	onSubmit,
	onCancel,
}: ScheduleFormProps) {
	const nameId = useId();
	const promptId = useId();
	const titleTemplateId = useId();
	const allowedToolsId = useId();
	const enabledId = useId();

	const [loading, setLoading] = useState(false);
	const [name, setName] = useState(schedule?.name ?? "");
	const [cron, setCron] = useState(schedule?.cron ?? "0 * * * *");
	const [prompt, setPrompt] = useState(schedule?.prompt ?? "");
	const [threadTitleTemplate, setThreadTitleTemplate] = useState(
		schedule?.threadTitleTemplate ?? "",
	);
	const [allowedTools, setAllowedTools] = useState(
		schedule?.allowedTools?.join(", ") ?? "",
	);
	const [enabled, setEnabled] = useState(schedule?.enabled ?? true);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();

		if (!name.trim() || !cron.trim() || !prompt.trim()) {
			return;
		}

		setLoading(true);
		try {
			const data: CreateScheduleInput = {
				name: name.trim(),
				cron: cron.trim(),
				prompt: prompt.trim(),
				enabled,
				...(threadTitleTemplate.trim() && {
					threadTitleTemplate: threadTitleTemplate.trim(),
				}),
				...(allowedTools.trim() && {
					allowedTools: allowedTools
						.split(",")
						.map((t) => t.trim())
						.filter(Boolean),
				}),
			};

			await onSubmit(data);
		} finally {
			setLoading(false);
		}
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-6">
			{/* Name */}
			<div>
				<Label htmlFor={nameId}>
					Name <span className="text-destructive">*</span>
				</Label>
				<Input
					id={nameId}
					value={name}
					onChange={(e) => setName(e.target.value)}
					placeholder="Daily backup"
					required
				/>
			</div>

			{/* Cron Expression */}
			<div>
				<Label className="mb-2 block">
					Cron Expression <span className="text-destructive">*</span>
				</Label>
				<CronExpressionHelper value={cron} onChange={setCron} />
			</div>

			{/* Prompt */}
			<div>
				<Label htmlFor={promptId}>
					Prompt <span className="text-destructive">*</span>
				</Label>
				<Textarea
					id={promptId}
					value={prompt}
					onChange={(e) => setPrompt(e.target.value)}
					placeholder="What should the agent do?"
					rows={4}
					required
				/>
				<p className="text-muted-foreground mt-1 text-xs">
					The instructions the agent will follow when this schedule runs
				</p>
			</div>

			{/* Thread Title Template */}
			<div>
				<Label htmlFor={titleTemplateId}>Thread Title Template</Label>
				<Input
					id={titleTemplateId}
					value={threadTitleTemplate}
					onChange={(e) => setThreadTitleTemplate(e.target.value)}
					placeholder="Daily Backup - {date}"
				/>
				<p className="text-muted-foreground mt-1 text-xs">
					Optional: Template for thread titles (supports {"{date}"} placeholder)
				</p>
			</div>

			{/* Allowed Tools */}
			<div>
				<Label htmlFor={allowedToolsId}>Allowed Tools</Label>
				<Input
					id={allowedToolsId}
					value={allowedTools}
					onChange={(e) => setAllowedTools(e.target.value)}
					placeholder="fs, shell, email"
				/>
				<p className="text-muted-foreground mt-1 text-xs">
					Optional: Comma-separated list of allowed tools
				</p>
			</div>

			{/* Enabled Toggle */}
			<div className="flex items-center gap-2">
				<Switch id={enabledId} checked={enabled} onCheckedChange={setEnabled} />
				<Label htmlFor={enabledId} className="cursor-pointer">
					Enabled
				</Label>
			</div>

			{/* Actions */}
			<div className="flex gap-2 justify-end">
				<Button type="button" variant="outline" onClick={onCancel}>
					Cancel
				</Button>
				<Button type="submit" disabled={loading}>
					{loading ? "Saving..." : schedule ? "Update" : "Create"} Schedule
				</Button>
			</div>
		</form>
	);
}
