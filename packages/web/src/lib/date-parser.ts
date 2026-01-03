/**
 * Natural language date parsing utility
 * 
 * Provides simple parsing of common date expressions like:
 * - "today", "tomorrow", "yesterday"
 * - "next monday", "this friday"
 * - "in 3 days", "in a week"
 * - "next week", "this weekend"
 * - "jan 15", "january 15th"
 */

type ParseResult = {
	date: Date;
	confidence: "high" | "medium" | "low";
} | null;

const WEEKDAYS = [
	"sunday",
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday",
];

const WEEKDAY_ABBREVS: Record<string, number> = {
	sun: 0,
	mon: 1,
	tue: 2,
	wed: 3,
	thu: 4,
	fri: 5,
	sat: 6,
};

const MONTH_ABBREVS: Record<string, number> = {
	jan: 0,
	feb: 1,
	mar: 2,
	apr: 3,
	may: 4,
	jun: 5,
	jul: 6,
	aug: 7,
	sep: 8,
	oct: 9,
	nov: 10,
	dec: 11,
};

/**
 * Parse a natural language date string
 */
export function parseNaturalDate(input: string): ParseResult {
	const text = input.toLowerCase().trim();
	const today = new Date();
	today.setHours(0, 0, 0, 0);

	// Empty input
	if (!text) return null;

	// Exact matches
	if (text === "today" || text === "tod") {
		return { date: today, confidence: "high" };
	}

	if (text === "tomorrow" || text === "tom" || text === "tmr" || text === "tmrw") {
		const date = new Date(today);
		date.setDate(date.getDate() + 1);
		return { date, confidence: "high" };
	}

	if (text === "yesterday") {
		const date = new Date(today);
		date.setDate(date.getDate() - 1);
		return { date, confidence: "high" };
	}

	// "this weekend" or "weekend"
	if (text === "weekend" || text === "this weekend") {
		const date = new Date(today);
		const day = date.getDay();
		const daysUntilSaturday = day === 0 ? 6 : 6 - day;
		date.setDate(date.getDate() + daysUntilSaturday);
		return { date, confidence: "high" };
	}

	// "next week"
	if (text === "next week") {
		const date = new Date(today);
		const day = date.getDay();
		const daysUntilMonday = day === 0 ? 1 : 8 - day;
		date.setDate(date.getDate() + daysUntilMonday);
		return { date, confidence: "high" };
	}

	// "this week" - means this friday
	if (text === "this week") {
		const date = new Date(today);
		const day = date.getDay();
		const daysUntilFriday = day <= 5 ? 5 - day : 0;
		date.setDate(date.getDate() + daysUntilFriday);
		return { date, confidence: "medium" };
	}

	// "in X days/weeks/months"
	const inPattern = /^in\s+(\d+|a|an|one|two|three)\s+(day|days|week|weeks|month|months)$/;
	const inMatch = text.match(inPattern);
	if (inMatch) {
		let amount = 1;
		const amountStr = inMatch[1];
		if (amountStr === "a" || amountStr === "an" || amountStr === "one") {
			amount = 1;
		} else if (amountStr === "two") {
			amount = 2;
		} else if (amountStr === "three") {
			amount = 3;
		} else {
			amount = Number.parseInt(amountStr, 10);
		}

		const unit = inMatch[2];
		const date = new Date(today);

		if (unit.startsWith("day")) {
			date.setDate(date.getDate() + amount);
		} else if (unit.startsWith("week")) {
			date.setDate(date.getDate() + amount * 7);
		} else if (unit.startsWith("month")) {
			date.setMonth(date.getMonth() + amount);
		}

		return { date, confidence: "high" };
	}

	// "next monday", "this friday", etc.
	const weekdayPattern = /^(next|this)?\s*(sun(?:day)?|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?)$/;
	const weekdayMatch = text.match(weekdayPattern);
	if (weekdayMatch) {
		const modifier = weekdayMatch[1] || "this";
		const dayInput = weekdayMatch[2].substring(0, 3);
		const targetDay = WEEKDAY_ABBREVS[dayInput];

		if (targetDay !== undefined) {
			const date = new Date(today);
			const currentDay = date.getDay();
			let daysToAdd = targetDay - currentDay;

			if (modifier === "next") {
				// "next X" always means the next occurrence
				if (daysToAdd <= 0) {
					daysToAdd += 7;
				}
			} else {
				// "this X" - if today or past, go to next week
				if (daysToAdd < 0) {
					daysToAdd += 7;
				}
			}

			date.setDate(date.getDate() + daysToAdd);
			return { date, confidence: "high" };
		}
	}

	// Just a weekday name
	const weekdayIndex = WEEKDAYS.indexOf(text);
	if (weekdayIndex !== -1) {
		const date = new Date(today);
		const currentDay = date.getDay();
		let daysToAdd = weekdayIndex - currentDay;
		if (daysToAdd <= 0) {
			daysToAdd += 7;
		}
		date.setDate(date.getDate() + daysToAdd);
		return { date, confidence: "medium" };
	}

	// Abbreviated weekday
	if (WEEKDAY_ABBREVS[text] !== undefined) {
		const targetDay = WEEKDAY_ABBREVS[text];
		const date = new Date(today);
		const currentDay = date.getDay();
		let daysToAdd = targetDay - currentDay;
		if (daysToAdd <= 0) {
			daysToAdd += 7;
		}
		date.setDate(date.getDate() + daysToAdd);
		return { date, confidence: "medium" };
	}

	// "jan 15", "january 15", "jan 15th", "15 jan", etc.
	const monthDayPattern = /^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?$/;
	const dayMonthPattern = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)$/;
	
	let monthMatch = text.match(monthDayPattern);
	if (monthMatch) {
		const monthStr = monthMatch[1].substring(0, 3);
		const day = Number.parseInt(monthMatch[2], 10);
		const month = MONTH_ABBREVS[monthStr];

		if (month !== undefined && day >= 1 && day <= 31) {
			const date = new Date(today.getFullYear(), month, day);
			// If the date is in the past, assume next year
			if (date < today) {
				date.setFullYear(date.getFullYear() + 1);
			}
			return { date, confidence: "high" };
		}
	}

	monthMatch = text.match(dayMonthPattern);
	if (monthMatch) {
		const day = Number.parseInt(monthMatch[1], 10);
		const monthStr = monthMatch[2].substring(0, 3);
		const month = MONTH_ABBREVS[monthStr];

		if (month !== undefined && day >= 1 && day <= 31) {
			const date = new Date(today.getFullYear(), month, day);
			if (date < today) {
				date.setFullYear(date.getFullYear() + 1);
			}
			return { date, confidence: "high" };
		}
	}

	// "15th" - just a day number this month
	const dayOnlyPattern = /^(\d{1,2})(?:st|nd|rd|th)?$/;
	const dayOnlyMatch = text.match(dayOnlyPattern);
	if (dayOnlyMatch) {
		const day = Number.parseInt(dayOnlyMatch[1], 10);
		if (day >= 1 && day <= 31) {
			const date = new Date(today.getFullYear(), today.getMonth(), day);
			// If the date is in the past, assume next month
			if (date <= today) {
				date.setMonth(date.getMonth() + 1);
			}
			return { date, confidence: "low" };
		}
	}

	return null;
}

/**
 * Format a date for display
 */
export function formatParsedDate(date: Date): string {
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	
	const tomorrow = new Date(today);
	tomorrow.setDate(tomorrow.getDate() + 1);
	
	const dateDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());

	if (dateDay.getTime() === today.getTime()) {
		return "Today";
	}
	if (dateDay.getTime() === tomorrow.getTime()) {
		return "Tomorrow";
	}

	return date.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}
