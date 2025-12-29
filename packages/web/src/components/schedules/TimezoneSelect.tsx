/**
 * TimezoneSelect - Searchable timezone selector
 *
 * Provides:
 * - All IANA timezones grouped by region
 * - UTC offset display
 * - Defaults to browser timezone
 */

import { useId, useMemo, useState } from "react";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";

interface TimezoneSelectProps {
	value: string;
	onChange: (value: string) => void;
	label?: string;
	required?: boolean;
}

interface TimezoneInfo {
	name: string;
	offset: string;
	region: string;
}

/**
 * Get UTC offset for a timezone at current time
 */
function getTimezoneOffset(timezone: string): string {
	try {
		const now = new Date();
		const formatter = new Intl.DateTimeFormat("en-US", {
			timeZone: timezone,
			timeZoneName: "shortOffset",
		});
		const parts = formatter.formatToParts(now);
		const offsetPart = parts.find((part) => part.type === "timeZoneName");
		return offsetPart?.value ?? "";
	} catch {
		return "";
	}
}

/**
 * Group timezones by region
 */
function groupTimezones(timezones: string[]): Record<string, TimezoneInfo[]> {
	const groups: Record<string, TimezoneInfo[]> = {};

	for (const tz of timezones) {
		const parts = tz.split("/");
		const region = parts[0] ?? "Other";
		const offset = getTimezoneOffset(tz);

		if (!groups[region]) {
			groups[region] = [];
		}

		groups[region].push({
			name: tz,
			offset,
			region,
		});
	}

	// Sort each group alphabetically
	for (const region of Object.keys(groups)) {
		groups[region].sort((a, b) => a.name.localeCompare(b.name));
	}

	return groups;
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

export function TimezoneSelect({
	value,
	onChange,
	label = "Timezone",
	required = false,
}: TimezoneSelectProps) {
	const labelId = useId();
	const [searchQuery, setSearchQuery] = useState("");

	// Get all IANA timezones
	const allTimezones = useMemo(() => {
		try {
			return Intl.supportedValuesOf("timeZone");
		} catch {
			// Fallback for older browsers
			return ["UTC"];
		}
	}, []);

	// Group and filter timezones
	const groupedTimezones = useMemo(() => {
		const filtered = searchQuery
			? allTimezones.filter((tz) =>
					tz.toLowerCase().includes(searchQuery.toLowerCase()),
				)
			: allTimezones;

		return groupTimezones(filtered);
	}, [allTimezones, searchQuery]);

	// Sort regions: put common ones first
	const sortedRegions = useMemo(() => {
		const regions = Object.keys(groupedTimezones);
		const priority = ["America", "Europe", "Asia", "UTC"];

		return regions.sort((a, b) => {
			const aIndex = priority.indexOf(a);
			const bIndex = priority.indexOf(b);

			if (aIndex !== -1 && bIndex !== -1) {
				return aIndex - bIndex;
			}
			if (aIndex !== -1) return -1;
			if (bIndex !== -1) return 1;

			return a.localeCompare(b);
		});
	}, [groupedTimezones]);

	// Get display value with offset
	const displayValue = useMemo(() => {
		if (!value) return undefined;
		const offset = getTimezoneOffset(value);
		return offset ? `${value} (${offset})` : value;
	}, [value]);

	return (
		<div>
			{label && (
				<Label htmlFor={labelId}>
					{label}
					{required && <span className="text-destructive"> *</span>}
				</Label>
			)}

			<Select value={value} onValueChange={onChange}>
				<SelectTrigger id={labelId} className="w-full">
					<SelectValue placeholder="Select timezone...">
						{displayValue}
					</SelectValue>
				</SelectTrigger>
				<SelectContent>
					{/* Search input */}
					<div className="p-2 border-b sticky top-0 bg-popover z-10">
						<Input
							placeholder="Search timezones..."
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
							className="h-8"
							autoFocus={false}
							onClick={(e) => e.stopPropagation()}
							onKeyDown={(e) => e.stopPropagation()}
						/>
					</div>

					{/* Timezone groups */}
					{sortedRegions.length > 0 ? (
						sortedRegions.map((region) => (
							<SelectGroup key={region}>
								<SelectLabel>{region}</SelectLabel>
								{groupedTimezones[region]?.map((tz) => (
									<SelectItem key={tz.name} value={tz.name}>
										<span className="flex items-center justify-between w-full gap-2">
											<span className="truncate">{tz.name}</span>
											{tz.offset && (
												<span className="text-muted-foreground text-xs shrink-0">
													{tz.offset}
												</span>
											)}
										</span>
									</SelectItem>
								))}
							</SelectGroup>
						))
					) : (
						<div className="p-4 text-center text-sm text-muted-foreground">
							No timezones found
						</div>
					)}
				</SelectContent>
			</Select>

			<p className="text-muted-foreground mt-1 text-xs">
				Default: {getBrowserTimezone()}
			</p>
		</div>
	);
}
