/**
 * ScheduleForm - Create/edit form for schedules
 *
 * Provides form inputs for:
 * - Schedule type (recurring/once)
 * - Name
 * - Cron expression (recurring) or datetime (one-time)
 * - Timezone
 * - Prompt
 * - Thread title template (optional)
 * - Allowed tools (optional)
 * - Retry configuration
 * - Enabled status
 */

import type { CreateScheduleInput, Schedule } from "@remy/core";
import { useId, useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { CronExpressionHelper } from "./CronExpressionHelper";
import { TimezoneSelect } from "./TimezoneSelect";

interface ScheduleFormProps {
	schedule?: Schedule;
	onSubmit: (data: CreateScheduleInput) => Promise<void>;
	onCancel: () => void;
}

/**
 * Get browser's default timezone
 */
function getBrowserTimezone(): string {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone;
	} catch {
		return "UTC";
	}
}

/**
 * Format date for datetime-local input (YYYY-MM-DDTHH:mm)
 */
function formatDatetimeLocal(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	const hours = String(date.getHours()).padStart(2, "0");
	const minutes = String(date.getMinutes()).padStart(2, "0");
	return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Get minimum datetime for datetime-local input (now)
 */
function getMinDatetime(): string {
	return formatDatetimeLocal(new Date());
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
	const runAtId = useId();
	const retryEnabledId = useId();
	const maxRetriesId = useId();
	const retryDelayId = useId();
	const functionConfigId = useId();
	const functionSelectId = useId();

	const [loading, setLoading] = useState(false);
	const [scheduleType, setScheduleType] = useState<"recurring" | "once">(
		schedule?.type ?? "recurring",
	);
	const [executionType, setExecutionType] = useState<"agent" | "function">(
		schedule?.execution ?? "agent",
	);
	const [name, setName] = useState(schedule?.name ?? "");
	const [cron, setCron] = useState(
		schedule?.type === "recurring" ? schedule.cron : "0 * * * *",
	);
	const [runAt, setRunAt] = useState(
		schedule?.type === "once"
			? formatDatetimeLocal(schedule.runAt)
			: getMinDatetime(),
	);
	const [timezone, setTimezone] = useState(
		schedule?.timezone ?? getBrowserTimezone(),
	);
	const [prompt, setPrompt] = useState(
		schedule?.execution === "agent" ? schedule.prompt : "",
	);
	const [threadTitleTemplate, setThreadTitleTemplate] = useState(
		schedule?.execution === "agent" ? schedule.threadTitleTemplate ?? "" : "",
	);
	const [allowedTools, setAllowedTools] = useState(
		schedule?.execution === "agent" ? schedule.allowedTools?.join(", ") ?? "" : "",
	);
	const [functionName, setFunctionName] = useState(
		schedule?.execution === "function" ? schedule.function : "",
	);
	const [functionConfig, setFunctionConfig] = useState(
		schedule?.execution === "function" && schedule.config
			? JSON.stringify(schedule.config, null, 2)
			: "",
	);
	const [availableFunctions, setAvailableFunctions] = useState<
		Array<{ name: string; description: string }>
	>([]);
	const [enabled, setEnabled] = useState(schedule?.enabled ?? true);
	const [retryEnabled, setRetryEnabled] = useState(
		schedule?.retryEnabled ?? false,
	);
	const [maxRetries, setMaxRetries] = useState(
		schedule?.maxRetries?.toString() ?? "3",
	);
	const [retryDelayMs, setRetryDelayMs] = useState(
		schedule?.retryDelayMs?.toString() ?? "60000",
	);

	// Fetch available functions when execution type is 'function'
	useEffect(() => {
		if (executionType === "function") {
			fetch("/api/scheduler/functions")
				.then((res) => res.json())
				.then((data) => {
					setAvailableFunctions(data.functions || []);
				})
				.catch((err) => {
					console.error("Failed to fetch functions:", err);
				});
		}
	}, [executionType]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();

		// Validate based on execution type
		if (!name.trim()) {
			return;
		}

		if (executionType === "agent" && !prompt.trim()) {
			return;
		}

		if (executionType === "function" && !functionName.trim()) {
			return;
		}

		if (scheduleType === "recurring" && !cron.trim()) {
			return;
		}

		if (scheduleType === "once" && !runAt) {
			return;
		}

		setLoading(true);
		try {
			const baseData = {
				name: name.trim(),
				enabled,
				timezone,
				retryEnabled,
				...(retryEnabled && {
					maxRetries: Number.parseInt(maxRetries, 10),
					retryDelayMs: Number.parseInt(retryDelayMs, 10),
				}),
			};

			const executionData =
				executionType === "agent"
					? {
							execution: "agent" as const,
							prompt: prompt.trim(),
							...(threadTitleTemplate.trim() && {
								threadTitleTemplate: threadTitleTemplate.trim(),
							}),
							...(allowedTools.trim() && {
								allowedTools: allowedTools
									.split(",")
									.map((t) => t.trim())
									.filter(Boolean),
							}),
						}
					: {
							execution: "function" as const,
							function: functionName.trim(),
							...(functionConfig.trim() && {
								config: JSON.parse(functionConfig.trim()),
							}),
						};

			const data: CreateScheduleInput =
				scheduleType === "recurring"
					? {
							...baseData,
							...executionData,
							type: "recurring",
							cron: cron.trim(),
						}
					: {
							...baseData,
							...executionData,
							type: "once",
							runAt: new Date(runAt),
						};

			await onSubmit(data);
		} catch (err) {
			console.error("Form submission error:", err);
		} finally {
			setLoading(false);
		}
	};

	return (
		<form onSubmit={handleSubmit} className="space-y-6">
			{/* Header Section: Type and Enabled Status */}
			<div className="grid grid-cols-1 gap-6 md:grid-cols-2 items-start">
				{/* Schedule Type */}
				<div>
					<Label className="mb-2 block">
						Schedule Type <span className="text-destructive">*</span>
					</Label>
					<div className="flex gap-2">
						<Button
							type="button"
							variant={scheduleType === "recurring" ? "default" : "outline"}
							onClick={() => setScheduleType("recurring")}
							disabled={!!schedule}
							className="flex-1"
						>
							Recurring
						</Button>
						<Button
							type="button"
							variant={scheduleType === "once" ? "default" : "outline"}
							onClick={() => setScheduleType("once")}
							disabled={!!schedule}
							className="flex-1"
						>
							One-time
						</Button>
					</div>
					{schedule && (
						<p className="text-muted-foreground mt-1 text-xs">
							Schedule type cannot be changed after creation
						</p>
					)}
				</div>

				{/* Enabled Toggle */}
				<div className="flex items-center gap-2 h-full md:mt-8 md:justify-end">
					<Switch
						id={enabledId}
						checked={enabled}
						onCheckedChange={setEnabled}
					/>
					<Label htmlFor={enabledId} className="cursor-pointer font-medium">
						Enable Schedule
					</Label>
				</div>
			</div>

			{/* Execution Type */}
			<div>
				<Label className="mb-2 block">
					Execution Type <span className="text-destructive">*</span>
				</Label>
				<div className="flex gap-2">
					<Button
						type="button"
						variant={executionType === "agent" ? "default" : "outline"}
						onClick={() => setExecutionType("agent")}
						disabled={!!schedule}
						className="flex-1"
					>
						Agent
					</Button>
					<Button
						type="button"
						variant={executionType === "function" ? "default" : "outline"}
						onClick={() => setExecutionType("function")}
						disabled={!!schedule}
						className="flex-1"
					>
						Function
					</Button>
				</div>
				{schedule && (
					<p className="text-muted-foreground mt-1 text-xs">
						Execution type cannot be changed after creation
					</p>
				)}
				<p className="text-muted-foreground mt-1 text-xs">
					{executionType === "agent"
						? "Run an AI agent with a custom prompt"
						: "Run a deterministic function with optional configuration"}
				</p>
			</div>

			{/* Main Settings */}
			<div className="grid grid-cols-1 gap-6">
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

				{/* Timezone */}
				<div>
					<TimezoneSelect
						value={timezone}
						onChange={setTimezone}
						label="Timezone"
						required
					/>
				</div>
			</div>

			{/* Conditional Timing Input */}
			{scheduleType === "recurring" ? (
				<div className="border rounded-lg p-4 bg-muted/20">
					<Label className="mb-2 block">
						Cron Expression <span className="text-destructive">*</span>
					</Label>
					<CronExpressionHelper value={cron} onChange={setCron} />
				</div>
			) : (
				<div className="border rounded-lg p-4 bg-muted/20">
					<Label htmlFor={runAtId}>
						Run At <span className="text-destructive">*</span>
					</Label>
					<Input
						id={runAtId}
						type="datetime-local"
						value={runAt}
						onChange={(e) => setRunAt(e.target.value)}
						min={getMinDatetime()}
						required
					/>
					<p className="text-muted-foreground mt-1 text-xs">
						Schedule will run once at the specified time
					</p>
				</div>
			)}

			{/* Agent-specific fields */}
			{executionType === "agent" ? (
				<>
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
							className="font-mono text-sm"
						/>
						<p className="text-muted-foreground mt-1 text-xs">
							The instructions the agent will follow when this schedule runs
						</p>
					</div>
				</>
			) : (
				<>
					{/* Function selection */}
					<div>
						<Label htmlFor={functionSelectId}>
							Function <span className="text-destructive">*</span>
						</Label>
						<Select
							value={functionName}
							onValueChange={setFunctionName}
							required
						>
							<SelectTrigger id={functionSelectId}>
								<SelectValue placeholder="Select a function..." />
							</SelectTrigger>
							<SelectContent>
								{availableFunctions.map((fn) => (
									<SelectItem key={fn.name} value={fn.name}>
										<div className="flex flex-col">
											<span className="font-medium">{fn.name}</span>
											<span className="text-xs text-muted-foreground">
												{fn.description}
											</span>
										</div>
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<p className="text-muted-foreground mt-1 text-xs">
							Select the function to execute when this schedule runs
						</p>
					</div>

					{/* Function configuration */}
					<div>
						<Label htmlFor={functionConfigId}>Function Configuration (JSON)</Label>
						<Textarea
							id={functionConfigId}
							value={functionConfig}
							onChange={(e) => setFunctionConfig(e.target.value)}
							placeholder='{\n  "key": "value"\n}'
							rows={4}
							className="font-mono text-sm"
						/>
						<p className="text-muted-foreground mt-1 text-xs">
							Optional: Function-specific configuration as JSON
						</p>
					</div>
				</>
			)}

			{/* Agent-specific Advanced Options */}
			{executionType === "agent" && (
				<div className="grid grid-cols-1 gap-6 md:grid-cols-2">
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
							Optional: Template for thread titles (supports {"{date}"})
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
				</div>
			)}

			{/* Retry Configuration */}
			<div className="space-y-4 border rounded-lg p-4 bg-muted/20">
				<div className="flex items-center gap-2">
					<Switch
						id={retryEnabledId}
						checked={retryEnabled}
						onCheckedChange={setRetryEnabled}
					/>
					<Label htmlFor={retryEnabledId} className="cursor-pointer font-medium">
						Enable Retry on Failure
					</Label>
				</div>

				{retryEnabled && (
					<div className="grid grid-cols-1 gap-4 md:grid-cols-2 pt-2 animate-in fade-in slide-in-from-top-2 duration-200">
						<div>
							<Label htmlFor={maxRetriesId}>Max Retries</Label>
							<Input
								id={maxRetriesId}
								type="number"
								min="1"
								max="10"
								value={maxRetries}
								onChange={(e) => setMaxRetries(e.target.value)}
								placeholder="3"
							/>
							<p className="text-muted-foreground mt-1 text-xs">
								Maximum number of retry attempts (1-10)
							</p>
						</div>

						<div>
							<Label htmlFor={retryDelayId}>Retry Delay (ms)</Label>
							<Input
								id={retryDelayId}
								type="number"
								min="0"
								step="1000"
								value={retryDelayMs}
								onChange={(e) => setRetryDelayMs(e.target.value)}
								placeholder="60000"
							/>
							<p className="text-muted-foreground mt-1 text-xs">
								Initial delay in milliseconds (default: 60000 = 1 min)
							</p>
						</div>
					</div>
				)}
			</div>

			{/* Actions */}
			<div className="flex gap-2 justify-end pt-4 border-t">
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
