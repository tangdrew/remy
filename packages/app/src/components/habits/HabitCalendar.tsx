/**
 * HabitCalendar - Monthly calendar view showing completed days
 */

import {
	eachDayOfInterval,
	endOfMonth,
	endOfWeek,
	format,
	isSameMonth,
	startOfMonth,
	startOfWeek,
} from "date-fns";
import type { HabitEntry } from "../../types/habit";

interface HabitCalendarProps {
	entries: HabitEntry[];
	month: Date;
}

export function HabitCalendar({ entries, month }: HabitCalendarProps) {
	const monthStart = startOfMonth(month);
	const monthEnd = endOfMonth(month);
	const calendarStart = startOfWeek(monthStart);
	const calendarEnd = endOfWeek(monthEnd);

	const days = eachDayOfInterval({
		start: calendarStart,
		end: calendarEnd,
	});

	const isCompleted = (date: Date): boolean => {
		const dateStr = format(date, "yyyy-MM-dd");
		const entry = entries.find((e) => e.date === dateStr);

		if (!entry) return false;

		return typeof entry.completed === "boolean"
			? entry.completed
			: entry.completed > 0;
	};

	const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

	return (
		<div className="space-y-2">
			<div className="grid grid-cols-7 gap-2 text-center">
				{weekDays.map((day) => (
					<div key={day} className="text-xs font-medium text-muted-foreground">
						{day}
					</div>
				))}
			</div>
			<div className="grid grid-cols-7 gap-2">
				{days.map((day) => {
					const completed = isCompleted(day);
					const isCurrentMonth = isSameMonth(day, month);
					const isToday =
						format(day, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd");

					return (
						<div
							key={day.toISOString()}
							className={`
                aspect-square flex items-center justify-center text-sm rounded-md
                ${isCurrentMonth ? "text-foreground" : "text-muted-foreground"}
                ${completed ? "bg-primary text-primary-foreground font-semibold" : "bg-muted"}
                ${isToday ? "ring-2 ring-ring ring-offset-2" : ""}
              `}
						>
							<div className="flex flex-col items-center justify-center">
								<span>{format(day, "d")}</span>
								{completed && <span className="text-xs">✓</span>}
							</div>
						</div>
					);
				})}
			</div>
		</div>
	);
}
