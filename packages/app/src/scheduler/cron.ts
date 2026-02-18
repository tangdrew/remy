/**
 * Cron parser utilities for schedule management
 */

import { CronExpressionParser } from "cron-parser";
import type { Schedule } from "@/db/schema";

/**
 * Get the next run time for a cron expression
 * @param cronExpr - Cron expression (e.g., "0 9 * * *")
 * @param after - Calculate next run after this date (defaults to now)
 * @param timezone - IANA timezone name (e.g., "America/New_York"). Defaults to UTC
 * @returns Next scheduled run time
 * @throws Error if cron expression is invalid
 */
export function getNextRunTime(
	cronExpr: string,
	after?: Date,
	timezone?: string,
): Date {
	try {
		const interval = CronExpressionParser.parse(cronExpr, {
			currentDate: after || new Date(),
			tz: timezone || "UTC",
		});
		return interval.next().toDate();
	} catch (error) {
		throw new Error(
			`Invalid cron expression "${cronExpr}": ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}

/**
 * Expand template variables in a string
 * Supported variables:
 * - {{date}} - Current date in YYYY-MM-DD format (UTC)
 * - {{datetime}} - Current datetime in ISO 8601 format (UTC)
 * - {{time}} - Current time in HH:MM:SS format (UTC)
 * - {{local_date}} - Current date in schedule's timezone (YYYY-MM-DD)
 * - {{local_time}} - Current time in schedule's timezone (HH:MM:SS)
 * - {{timezone}} - Schedule's timezone name
 * - {{day_of_week}} - Day of week in schedule's timezone (e.g., "Monday")
 * - {{month}} - Month name in schedule's timezone (e.g., "January")
 * - {{year}} - Year in schedule's timezone (YYYY)
 * - {{schedule_name}} - Name of the schedule
 *
 * @param template - Template string with variables
 * @param schedule - Schedule object for context
 * @returns Expanded string with variables replaced
 */
export function expandTemplate(template: string, schedule: Schedule): string {
	const now = new Date();
	const isoString = now.toISOString();

	// UTC-based variables (backward compatible)
	// Format date as YYYY-MM-DD
	const date = isoString.split("T")[0] || "";

	// Format time as HH:MM:SS
	const timePart = isoString.split("T")[1];
	const time = timePart?.split(".")[0] || "";

	// ISO 8601 datetime
	const datetime = isoString;

	// Timezone-aware variables
	const timezone = schedule.timezone || "UTC";

	// Create formatters for the schedule's timezone
	const dateFormatter = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});

	const timeFormatter = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hour12: false,
	});

	const dayFormatter = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		weekday: "long",
	});

	const monthFormatter = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		month: "long",
	});

	const yearFormatter = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		year: "numeric",
	});

	// Format local date as YYYY-MM-DD
	const dateParts = dateFormatter.formatToParts(now);
	const localDate = `${dateParts.find((p) => p.type === "year")?.value}-${dateParts.find((p) => p.type === "month")?.value}-${dateParts.find((p) => p.type === "day")?.value}`;

	// Yesterday in the schedule's timezone
	const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
	const yesterdayParts = dateFormatter.formatToParts(yesterday);
	const yesterdayDate = `${yesterdayParts.find((p) => p.type === "year")?.value}-${yesterdayParts.find((p) => p.type === "month")?.value}-${yesterdayParts.find((p) => p.type === "day")?.value}`;

	// Format local time as HH:MM:SS
	const timeParts = timeFormatter.formatToParts(now);
	const localTime = `${timeParts.find((p) => p.type === "hour")?.value}:${timeParts.find((p) => p.type === "minute")?.value}:${timeParts.find((p) => p.type === "second")?.value}`;

	const dayOfWeek = dayFormatter.format(now);
	const month = monthFormatter.format(now);
	const year = yearFormatter.format(now);

	// Replace all template variables
	return template
		.replace(/\{\{date\}\}/g, date)
		.replace(/\{\{datetime\}\}/g, datetime)
		.replace(/\{\{time\}\}/g, time)
		.replace(/\{\{local_date\}\}/g, localDate)
		.replace(/\{\{yesterday_date\}\}/g, yesterdayDate)
		.replace(/\{\{local_time\}\}/g, localTime)
		.replace(/\{\{timezone\}\}/g, timezone)
		.replace(/\{\{day_of_week\}\}/g, dayOfWeek)
		.replace(/\{\{month\}\}/g, month)
		.replace(/\{\{year\}\}/g, year)
		.replace(/\{\{schedule_name\}\}/g, schedule.name);
}
