/**
 * TimezoneSelect - Timezone selection dropdown
 */

import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";

interface TimezoneSelectProps {
	value: string;
	onChange: (value: string) => void;
}

// Common timezones
const TIMEZONES = [
	{ value: "UTC", label: "UTC" },
	{ value: "America/New_York", label: "Eastern Time (ET)" },
	{ value: "America/Chicago", label: "Central Time (CT)" },
	{ value: "America/Denver", label: "Mountain Time (MT)" },
	{ value: "America/Los_Angeles", label: "Pacific Time (PT)" },
	{ value: "America/Anchorage", label: "Alaska Time (AKT)" },
	{ value: "Pacific/Honolulu", label: "Hawaii Time (HT)" },
	{ value: "Europe/London", label: "London (GMT)" },
	{ value: "Europe/Paris", label: "Paris (CET)" },
	{ value: "Europe/Berlin", label: "Berlin (CET)" },
	{ value: "Asia/Tokyo", label: "Tokyo (JST)" },
	{ value: "Asia/Shanghai", label: "Shanghai (CST)" },
	{ value: "Asia/Singapore", label: "Singapore (SGT)" },
	{ value: "Australia/Sydney", label: "Sydney (AEDT)" },
];

export function TimezoneSelect({ value, onChange }: TimezoneSelectProps) {
	return (
		<div className="space-y-2">
			<Label>Timezone</Label>
			<Select value={value} onValueChange={onChange}>
				<SelectTrigger>
					<SelectValue placeholder="Select timezone" />
				</SelectTrigger>
				<SelectContent>
					{TIMEZONES.map((tz) => (
						<SelectItem key={tz.value} value={tz.value}>
							{tz.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</div>
	);
}
