/**
 * HabitContributionChart Component
 * GitHub-style contribution chart showing habit completion over a year
 *
 * Design: Deep module - simple interface, rich functionality
 * - Interface: Just pass habit + entries, get full-featured chart
 * - Implementation: Handles date math, grid layout, color mapping, tooltips
 */

import type { Habit, HabitEntry } from "@remy/core/types/habit";
import { useMemo, useState } from "react";

interface HabitContributionChartProps {
	habit: Habit;
	entries: HabitEntry[];
	/** Number of weeks to display (default: 53 for ~1 year) */
	weeksToShow?: number;
	/** Optional click handler for date selection */
	onDateClick?: (date: string) => void;
}

interface ContributionDay {
	date: string; // YYYY-MM-DD
	level: 0 | 1 | 2 | 3 | 4; // Intensity level
	completed: boolean;
	value?: number; // For numeric habits
}

/**
 * Calculate intensity level (0-4) for a habit entry
 * - Boolean habits: 0 (not done) or 4 (done)
 * - Numeric habits: 0-4 based on percentage of target
 */
function calculateLevel(
	habit: Habit,
	entry: HabitEntry | undefined,
): 0 | 1 | 2 | 3 | 4 {
	if (!entry || !entry.completed) return 0;

	if (habit.trackingType === "boolean") {
		return 4; // Boolean: either done (4) or not done (0)
	}

	// Numeric: scale based on target percentage
	if (entry.value == null || habit.targetValue == null) {
		return entry.value != null && entry.value > 0 ? 2 : 0;
	}

	const percentage = (entry.value / habit.targetValue) * 100;

	if (percentage >= 100) return 4;
	if (percentage >= 75) return 3;
	if (percentage >= 50) return 2;
	if (percentage >= 25) return 1;
	return 0;
}

/**
 * Get the color class for a given intensity level
 */
function getLevelColor(level: 0 | 1 | 2 | 3 | 4): string {
	const colors = {
		0: "bg-muted/30 hover:bg-muted/50", // Empty
		1: "bg-green-200 hover:bg-green-300", // 25%+
		2: "bg-green-400 hover:bg-green-500", // 50%+
		3: "bg-green-600 hover:bg-green-700", // 75%+
		4: "bg-green-700 hover:bg-green-800", // 100%
	};
	return colors[level];
}

/**
 * Generate array of weeks, each containing 7 days (Sun-Sat)
 */
function generateWeekGrid(
	startDate: Date,
	weeksToShow: number,
	entriesMap: Map<string, HabitEntry>,
	habit: Habit,
): ContributionDay[][] {
	const weeks: ContributionDay[][] = [];
	const currentDate = new Date(startDate);

	// Move to the start of the week (Sunday)
	currentDate.setDate(currentDate.getDate() - currentDate.getDay());

	for (let week = 0; week < weeksToShow; week++) {
		const weekDays: ContributionDay[] = [];

		for (let day = 0; day < 7; day++) {
			const dateStr = currentDate.toISOString().split("T")[0];
			const entry = entriesMap.get(dateStr);

			weekDays.push({
				date: dateStr,
				level: calculateLevel(habit, entry),
				completed: entry?.completed ?? false,
				value: entry?.value,
			});

			currentDate.setDate(currentDate.getDate() + 1);
		}

		weeks.push(weekDays);
	}

	return weeks;
}

/**
 * Get month labels for the week grid
 * Returns array of { month: string, weekIndex: number }
 */
function getMonthLabels(
	weeks: ContributionDay[][],
): Array<{ month: string; weekIndex: number }> {
	const labels: Array<{ month: string; weekIndex: number }> = [];
	let lastMonth = -1;

	weeks.forEach((week, index) => {
		// Check the first day of the week (Sunday)
		const firstDay = week[0];
		if (!firstDay) return;

		const date = new Date(firstDay.date);
		const month = date.getMonth();

		// Add label if this is a new month and not the first column
		if (month !== lastMonth && index > 0) {
			labels.push({
				month: date.toLocaleDateString("en-US", { month: "short" }),
				weekIndex: index,
			});
			lastMonth = month;
		} else if (index === 0) {
			// Always show first month
			labels.push({
				month: date.toLocaleDateString("en-US", { month: "short" }),
				weekIndex: index,
			});
			lastMonth = month;
		}
	});

	return labels;
}

export function HabitContributionChart({
	habit,
	entries,
	weeksToShow = 53,
	onDateClick,
}: HabitContributionChartProps) {
	const [hoveredDate, setHoveredDate] = useState<string | null>(null);

	// Create map of date -> entry for O(1) lookup
	const entriesMap = useMemo(() => {
		const map = new Map<string, HabitEntry>();
		for (const entry of entries) {
			map.set(entry.date, entry);
		}
		return map;
	}, [entries]);

	// Generate week grid starting from today going back
	const weeks = useMemo(() => {
		const endDate = new Date();
		const startDate = new Date(endDate);
		startDate.setDate(startDate.getDate() - weeksToShow * 7);
		return generateWeekGrid(startDate, weeksToShow, entriesMap, habit);
	}, [weeksToShow, entriesMap, habit]);

	// Get month labels
	const monthLabels = useMemo(() => getMonthLabels(weeks), [weeks]);

	// Get hovered day data for tooltip
	const hoveredDay = useMemo(() => {
		if (!hoveredDate) return null;
		for (const week of weeks) {
			const day = week.find((d) => d.date === hoveredDate);
			if (day) return day;
		}
		return null;
	}, [hoveredDate, weeks]);

	return (
		<div className="flex flex-col gap-3">
			{/* Chart */}
			<div className="relative overflow-x-auto">
				{/* Month labels */}
				<div className="flex mb-2 ml-8 text-xs text-muted-foreground">
					{monthLabels.map(({ month, weekIndex }) => (
						<div
							key={`${month}-${weekIndex}`}
							className="absolute"
							style={{ left: `${weekIndex * 12 + 32}px` }}
						>
							{month}
						</div>
					))}
				</div>

				{/* Grid */}
				<div className="flex gap-[2px]">
					{/* Day labels */}
					<div className="flex flex-col gap-[2px] text-[10px] text-muted-foreground pr-1">
						<div className="h-[10px]" /> {/* Spacer for alignment */}
						<div className="h-[10px]">Mon</div>
						<div className="h-[10px]" />
						<div className="h-[10px]">Wed</div>
						<div className="h-[10px]" />
						<div className="h-[10px]">Fri</div>
						<div className="h-[10px]" />
					</div>

					{/* Week columns */}
					{weeks.map((week) => {
						// Use first day's date as unique key for the week
						const weekKey = week[0]?.date || `week-${Math.random()}`;
						return (
							<div key={weekKey} className="flex flex-col gap-[2px]">
								{week.map((day) => (
									<button
										key={day.date}
										type="button"
										className={`
											w-[10px] h-[10px] rounded-sm transition-colors
											${getLevelColor(day.level)}
											${hoveredDate === day.date ? "ring-1 ring-primary" : ""}
										`}
										onMouseEnter={() => setHoveredDate(day.date)}
										onMouseLeave={() => setHoveredDate(null)}
										onClick={() => onDateClick?.(day.date)}
										aria-label={`${day.date}: ${day.completed ? "Completed" : "Not completed"}`}
									/>
								))}
							</div>
						);
					})}
				</div>
			</div>

			{/* Tooltip */}
			{hoveredDay && (
				<div className="text-xs p-2 bg-popover border rounded-md shadow-sm">
					<div className="font-medium">
						{new Date(hoveredDay.date).toLocaleDateString("en-US", {
							weekday: "short",
							year: "numeric",
							month: "short",
							day: "numeric",
						})}
					</div>
					{hoveredDay.completed ? (
						<div className="text-green-600">
							{habit.trackingType === "numeric" && hoveredDay.value != null ? (
								<>
									{hoveredDay.value} {habit.unit || "units"}
									{habit.targetValue && (
										<span className="text-muted-foreground ml-1">
											(
											{Math.round((hoveredDay.value / habit.targetValue) * 100)}
											%)
										</span>
									)}
								</>
							) : (
								"Completed"
							)}
						</div>
					) : (
						<div className="text-muted-foreground">Not completed</div>
					)}
				</div>
			)}

			{/* Legend */}
			<div className="flex items-center gap-2 text-xs text-muted-foreground">
				<span>Less</span>
				<div className="flex gap-[2px]">
					{([0, 1, 2, 3, 4] as const).map((level) => (
						<div
							key={level}
							className={`w-[10px] h-[10px] rounded-sm ${getLevelColor(level)}`}
						/>
					))}
				</div>
				<span>More</span>
			</div>
		</div>
	);
}
