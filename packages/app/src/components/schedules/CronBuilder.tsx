/**
 * CronBuilder - Visual cron expression builder
 */

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface CronBuilderProps {
	value: string;
	onChange: (value: string) => void;
}

export function CronBuilder({ value, onChange }: CronBuilderProps) {
	const [mode, setMode] = useState<"simple" | "custom">("simple");
	const [simpleConfig, setSimpleConfig] = useState({
		frequency: "daily",
		hour: "9",
		minute: "0",
		dayOfWeek: "1",
		dayOfMonth: "1",
	});

	const buildCronExpression = (config: typeof simpleConfig): string => {
		const { frequency, hour, minute, dayOfWeek, dayOfMonth } = config;

		switch (frequency) {
			case "hourly":
				return `${minute} * * * *`;
			case "daily":
				return `${minute} ${hour} * * *`;
			case "weekly":
				return `${minute} ${hour} * * ${dayOfWeek}`;
			case "monthly":
				return `${minute} ${hour} ${dayOfMonth} * *`;
			default:
				return "0 9 * * *"; // Default: daily at 9am
		}
	};

	const handleSimpleChange = (
		field: keyof typeof simpleConfig,
		value: string,
	) => {
		const newConfig = { ...simpleConfig, [field]: value };
		setSimpleConfig(newConfig);
		onChange(buildCronExpression(newConfig));
	};

	return (
		<div className="space-y-4">
			<Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
				<TabsList className="grid w-full grid-cols-2">
					<TabsTrigger value="simple">Simple</TabsTrigger>
					<TabsTrigger value="custom">Custom</TabsTrigger>
				</TabsList>

				<TabsContent value="simple" className="space-y-4">
					<div className="space-y-2">
						<Label>Frequency</Label>
						<Select
							value={simpleConfig.frequency}
							onValueChange={(v) => handleSimpleChange("frequency", v)}
						>
							<SelectTrigger>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="hourly">Hourly</SelectItem>
								<SelectItem value="daily">Daily</SelectItem>
								<SelectItem value="weekly">Weekly</SelectItem>
								<SelectItem value="monthly">Monthly</SelectItem>
							</SelectContent>
						</Select>
					</div>

					{simpleConfig.frequency !== "hourly" && (
						<div className="grid grid-cols-2 gap-4">
							<div className="space-y-2">
								<Label>Hour (0-23)</Label>
								<Input
									type="number"
									min="0"
									max="23"
									value={simpleConfig.hour}
									onChange={(e) => handleSimpleChange("hour", e.target.value)}
								/>
							</div>
							<div className="space-y-2">
								<Label>Minute (0-59)</Label>
								<Input
									type="number"
									min="0"
									max="59"
									value={simpleConfig.minute}
									onChange={(e) => handleSimpleChange("minute", e.target.value)}
								/>
							</div>
						</div>
					)}

					{simpleConfig.frequency === "hourly" && (
						<div className="space-y-2">
							<Label>Minute (0-59)</Label>
							<Input
								type="number"
								min="0"
								max="59"
								value={simpleConfig.minute}
								onChange={(e) => handleSimpleChange("minute", e.target.value)}
							/>
						</div>
					)}

					{simpleConfig.frequency === "weekly" && (
						<div className="space-y-2">
							<Label>Day of Week</Label>
							<Select
								value={simpleConfig.dayOfWeek}
								onValueChange={(v) => handleSimpleChange("dayOfWeek", v)}
							>
								<SelectTrigger>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="0">Sunday</SelectItem>
									<SelectItem value="1">Monday</SelectItem>
									<SelectItem value="2">Tuesday</SelectItem>
									<SelectItem value="3">Wednesday</SelectItem>
									<SelectItem value="4">Thursday</SelectItem>
									<SelectItem value="5">Friday</SelectItem>
									<SelectItem value="6">Saturday</SelectItem>
								</SelectContent>
							</Select>
						</div>
					)}

					{simpleConfig.frequency === "monthly" && (
						<div className="space-y-2">
							<Label>Day of Month (1-31)</Label>
							<Input
								type="number"
								min="1"
								max="31"
								value={simpleConfig.dayOfMonth}
								onChange={(e) =>
									handleSimpleChange("dayOfMonth", e.target.value)
								}
							/>
						</div>
					)}

					<div className="pt-2 text-xs text-muted-foreground">
						<p>Cron expression: {buildCronExpression(simpleConfig)}</p>
					</div>
				</TabsContent>

				<TabsContent value="custom" className="space-y-4">
					<div className="space-y-2">
						<Label>Cron Expression</Label>
						<Input
							value={value}
							onChange={(e) => onChange(e.target.value)}
							placeholder="0 9 * * *"
							className="font-mono"
						/>
						<p className="text-xs text-muted-foreground">
							Format: minute hour day-of-month month day-of-week
						</p>
						<p className="text-xs text-muted-foreground">
							Example: "0 9 * * *" = Every day at 9:00 AM
						</p>
					</div>
				</TabsContent>
			</Tabs>
		</div>
	);
}
