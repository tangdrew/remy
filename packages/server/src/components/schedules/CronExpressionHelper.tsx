/**
 * CronExpressionHelper - Visual cron builder with presets
 *
 * Provides:
 * - Common cron presets (every minute, hourly, daily, weekly, monthly)
 * - Visual cron expression builder
 * - Preview of next 5 run times
 */

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface CronPreset {
	label: string;
	value: string;
	description: string;
}

const CRON_PRESETS: CronPreset[] = [
	{
		label: "Every minute",
		value: "* * * * *",
		description: "Runs every minute",
	},
	{
		label: "Every hour",
		value: "0 * * * *",
		description: "Runs at the start of every hour",
	},
	{
		label: "Daily at 8am",
		value: "0 8 * * *",
		description: "Runs every day at 8:00 AM",
	},
	{
		label: "Weekly Monday 9am",
		value: "0 9 * * 1",
		description: "Runs every Monday at 9:00 AM",
	},
	{
		label: "Monthly 1st",
		value: "0 0 1 * *",
		description: "Runs on the 1st of every month at midnight",
	},
];

interface CronExpressionHelperProps {
	value: string;
	onChange: (value: string) => void;
}

export function CronExpressionHelper({
	value,
	onChange,
}: CronExpressionHelperProps) {
	const [showBuilder, setShowBuilder] = useState(false);
	const cronExpressionId = useId();
	const minuteId = useId();
	const hourId = useId();
	const dayOfMonthId = useId();
	const monthId = useId();
	const dayOfWeekId = useId();

	// Parse cron expression
	const parts = value.split(" ");
	const [
		minute = "*",
		hour = "*",
		dayOfMonth = "*",
		month = "*",
		dayOfWeek = "*",
	] = parts;

	const handlePresetSelect = (preset: string) => {
		onChange(preset);
	};

	const handleBuilderChange = (part: string, newValue: string) => {
		const updatedParts = [minute, hour, dayOfMonth, month, dayOfWeek];
		const index = [
			"minute",
			"hour",
			"dayOfMonth",
			"month",
			"dayOfWeek",
		].indexOf(part);
		updatedParts[index] = newValue;
		onChange(updatedParts.join(" "));
	};

	// Calculate next 5 run times (simplified - just shows the pattern)
	const getNextRunTimes = (cronExpr: string): string[] => {
		// This is a simplified preview - in production you'd use a library like cron-parser
		const now = new Date();
		const times: string[] = [];

		try {
			// Simple logic for common patterns
			const [min, hr] = cronExpr.split(" ");

			if (cronExpr === "* * * * *") {
				// Every minute
				for (let i = 1; i <= 5; i++) {
					const next = new Date(now.getTime() + i * 60000);
					times.push(next.toLocaleString());
				}
			} else if (min !== "*" && hr !== "*") {
				// Specific time
				for (let i = 0; i < 5; i++) {
					const next = new Date(now);
					next.setDate(next.getDate() + i);
					next.setHours(
						Number.parseInt(hr, 10),
						Number.parseInt(min, 10),
						0,
						0,
					);
					if (next > now) {
						times.push(next.toLocaleString());
					}
				}
			} else {
				// Generic placeholder
				times.push("Next run time will be calculated by the scheduler");
			}
		} catch {
			times.push("Invalid cron expression");
		}

		return times.slice(0, 5);
	};

	const nextRuns = getNextRunTimes(value);

	return (
		<div className="space-y-4">
			{/* Presets */}
			<div>
				<Label className="mb-2 block">Quick Presets</Label>
				<div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
					{CRON_PRESETS.map((preset) => (
						<Button
							key={preset.value}
							type="button"
							variant={value === preset.value ? "default" : "outline"}
							size="sm"
							onClick={() => handlePresetSelect(preset.value)}
							className="justify-start text-left h-auto py-2 whitespace-normal"
							title={preset.description}
						>
							{preset.label}
						</Button>
					))}
				</div>
			</div>

			{/* Custom Expression */}
			<div>
				<Label htmlFor={cronExpressionId}>Cron Expression</Label>
				<Input
					id={cronExpressionId}
					value={value}
					onChange={(e) => onChange(e.target.value)}
					placeholder="* * * * *"
					className="font-mono"
				/>
				<p className="text-muted-foreground mt-1 text-xs">
					Format: minute hour day-of-month month day-of-week
				</p>
			</div>

			{/* Visual Builder Toggle */}
			<Button
				type="button"
				variant="outline"
				size="sm"
				onClick={() => setShowBuilder(!showBuilder)}
			>
				{showBuilder ? "Hide" : "Show"} Visual Builder
			</Button>

			{/* Visual Builder */}
			{showBuilder && (
				<Card>
					<CardHeader>
						<CardTitle className="text-base">Visual Builder</CardTitle>
						<CardDescription>
							Build your cron expression visually
						</CardDescription>
					</CardHeader>
					<CardContent className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-5">
						<div>
							<Label htmlFor={minuteId} className="text-xs">
								Minute
							</Label>
							<Input
								id={minuteId}
								value={minute}
								onChange={(e) => handleBuilderChange("minute", e.target.value)}
								placeholder="*"
								className="font-mono"
							/>
							<p className="text-muted-foreground mt-1 text-xs">0-59 or *</p>
						</div>
						<div>
							<Label htmlFor={hourId} className="text-xs">
								Hour
							</Label>
							<Input
								id={hourId}
								value={hour}
								onChange={(e) => handleBuilderChange("hour", e.target.value)}
								placeholder="*"
								className="font-mono"
							/>
							<p className="text-muted-foreground mt-1 text-xs">0-23 or *</p>
						</div>
						<div>
							<Label htmlFor={dayOfMonthId} className="text-xs">
								Day of Month
							</Label>
							<Input
								id={dayOfMonthId}
								value={dayOfMonth}
								onChange={(e) =>
									handleBuilderChange("dayOfMonth", e.target.value)
								}
								placeholder="*"
								className="font-mono"
							/>
							<p className="text-muted-foreground mt-1 text-xs">1-31 or *</p>
						</div>
						<div>
							<Label htmlFor={monthId} className="text-xs">
								Month
							</Label>
							<Input
								id={monthId}
								value={month}
								onChange={(e) => handleBuilderChange("month", e.target.value)}
								placeholder="*"
								className="font-mono"
							/>
							<p className="text-muted-foreground mt-1 text-xs">1-12 or *</p>
						</div>
						<div>
							<Label htmlFor={dayOfWeekId} className="text-xs">
								Day of Week
							</Label>
							<Input
								id={dayOfWeekId}
								value={dayOfWeek}
								onChange={(e) =>
									handleBuilderChange("dayOfWeek", e.target.value)
								}
								placeholder="*"
								className="font-mono"
							/>
							<p className="text-muted-foreground mt-1 text-xs">0-6 or *</p>
						</div>
					</CardContent>
				</Card>
			)}

			{/* Next Run Preview */}
			<div>
				<Label className="mb-2 block">Next 5 Run Times (Preview)</Label>
				<Card>
					<CardContent className="pt-4">
						<ul className="space-y-1 text-sm">
							{nextRuns.map((time) => (
								<li key={time} className="text-muted-foreground">
									{time}
								</li>
							))}
						</ul>
					</CardContent>
				</Card>
			</div>
		</div>
	);
}
