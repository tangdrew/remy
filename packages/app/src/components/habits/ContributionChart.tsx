/**
 * ContributionChart - GitHub-style heatmap showing habit activity
 */

import * as d3 from "d3";
import { addDays, format, startOfWeek, subDays } from "date-fns";
import { useEffect, useRef } from "react";
import type { HabitEntry } from "../../types/habit";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

interface ContributionChartProps {
	entries: HabitEntry[];
	habitIds?: string[];
}

interface DayData {
	date: string;
	count: number;
	formattedDate: string;
}

export function ContributionChart({
	entries,
	habitIds,
}: ContributionChartProps) {
	const svgRef = useRef<SVGSVGElement>(null);
	const tooltipRef = useRef<HTMLDivElement>(null);

	// Chart configuration
	const cellSize = 12;
	const cellGap = 3;
	const weekCount = 53;
	const daysInWeek = 7;
	const margin = { top: 20, right: 20, bottom: 20, left: 30 };
	const width = weekCount * (cellSize + cellGap) + margin.left + margin.right;
	const height = daysInWeek * (cellSize + cellGap) + margin.top + margin.bottom;

	// Calculate total completions for the period
	const totalCompletions = entries.filter((e) => {
		const isCompleted =
			typeof e.completed === "boolean" ? e.completed : e.completed > 0;
		return isCompleted;
	}).length;

	useEffect(() => {
		if (!svgRef.current || !tooltipRef.current) return;

		const svg = d3.select(svgRef.current);
		const tooltip = d3.select(tooltipRef.current);

		// Clear previous content
		svg.selectAll("*").remove();

		// Filter entries if habitIds provided
		const filteredEntries = habitIds
			? entries.filter((e) => habitIds.includes(e.habitId))
			: entries;

		// Generate data for last 52 weeks (or weekCount)
		const today = new Date();
		const startDate = startOfWeek(subDays(today, (weekCount - 1) * 7));

		// Pre-build Map of date -> completed count for O(n+m) performance
		const dateCountMap = new Map<string, number>();
		for (const entry of filteredEntries) {
			const isCompleted =
				typeof entry.completed === "boolean"
					? entry.completed
					: entry.completed > 0;

			if (isCompleted) {
				dateCountMap.set(entry.date, (dateCountMap.get(entry.date) || 0) + 1);
			}
		}

		const data: DayData[] = [];
		for (let week = 0; week < weekCount; week++) {
			for (let day = 0; day < daysInWeek; day++) {
				const date = addDays(startDate, week * 7 + day);
				const dateStr = format(date, "yyyy-MM-dd");

				// Look up count from pre-built Map
				const count = dateCountMap.get(dateStr) || 0;

				data.push({
					date: dateStr,
					count,
					formattedDate: format(date, "MMM d, yyyy"),
				});
			}
		}

		// Color scale - GitHub-style discrete levels
		const maxCount = Math.max(...data.map((d) => d.count), 1);

		// Create 5 discrete levels like GitHub: 0, 1-25%, 26-50%, 51-75%, 76-100%
		const getColorLevel = (count: number): string => {
			if (count === 0) return "hsl(var(--muted))";
			const percentage = count / maxCount;
			// GitHub-style green gradient (from light to dark green)
			if (percentage <= 0.25) return "#9be9a8"; // Level 1 - lightest green
			if (percentage <= 0.5) return "#40c463"; // Level 2
			if (percentage <= 0.75) return "#30a14e"; // Level 3
			return "#216e39"; // Level 4 - darkest green
		};

		// Create grid
		const g = svg
			.append("g")
			.attr("transform", `translate(${margin.left}, ${margin.top})`);

		// Draw cells
		data.forEach((d, i) => {
			const week = Math.floor(i / daysInWeek);
			const day = i % daysInWeek;

			g.append("rect")
				.attr("x", week * (cellSize + cellGap))
				.attr("y", day * (cellSize + cellGap))
				.attr("width", cellSize)
				.attr("height", cellSize)
				.attr("rx", 2)
				.attr("fill", getColorLevel(d.count))
				.attr("stroke", "hsl(var(--border))")
				.attr("stroke-width", 0.5)
				.style("cursor", "pointer")
				.on("mouseenter", function (event) {
					d3.select(this)
						.attr("stroke", "hsl(var(--foreground))")
						.attr("stroke-width", 2);

					// Calculate position relative to container or viewport
					// We'll use simple positioning for now, could be improved
					const target = svg.node()?.parentElement as HTMLElement;
					if (!target) return;
					const [x, y] = d3.pointer(event, target);

					tooltip
						.style("opacity", 1)
						.style("left", `${x}px`)
						.style("top", `${y}px`)
						.style("transform", "translate(-50%, -100%) translate(-20px, -20px)")
						.html(
							`<div class="text-xs">
                <div class="font-semibold">${d.formattedDate}</div>
                <div>${d.count} ${d.count === 1 ? "habit" : "habits"} completed</div>
              </div>`,
						);
				})
				.on("mouseleave", function () {
					d3.select(this)
						.attr("stroke", "hsl(var(--border))")
						.attr("stroke-width", 0.5);

					tooltip.style("opacity", 0);
				});
		});

		// Add day labels
		const dayLabels = ["Mon", "Wed", "Fri"];
		dayLabels.forEach((label, i) => {
			const dayIndex = i * 2 + 1; // Mon=1, Wed=3, Fri=5
			g.append("text")
				.attr("x", -5)
				.attr("y", dayIndex * (cellSize + cellGap) + cellSize / 2)
				.attr("text-anchor", "end")
				.attr("dominant-baseline", "middle")
				.attr("font-size", "10px")
				.attr("fill", "hsl(var(--muted-foreground))")
				.text(label);
		});

		// Add month labels
		const months = [
			"Jan",
			"Feb",
			"Mar",
			"Apr",
			"May",
			"Jun",
			"Jul",
			"Aug",
			"Sep",
			"Oct",
			"Nov",
			"Dec",
		];
		let lastMonth = -1;
		data.forEach((d, i) => {
			const week = Math.floor(i / daysInWeek);
			const day = i % daysInWeek;
			const date = new Date(d.date);
			const month = date.getMonth();

			if (day === 0 && month !== lastMonth) {
				g.append("text")
					.attr("x", week * (cellSize + cellGap))
					.attr("y", -5)
					.attr("font-size", "10px")
					.attr("fill", "hsl(var(--muted-foreground))")
					.text(months[month]);
				lastMonth = month;
			}
		});

		// Add legend
		const legendColors = [
			{ color: "hsl(var(--muted))", label: "0" },
			{ color: "#9be9a8", label: "" },
			{ color: "#40c463", label: "" },
			{ color: "#30a14e", label: "" },
			{ color: "#216e39", label: "" },
		];
		const legendX = (weekCount - 8) * (cellSize + cellGap); // Position legend near end
		const legendY = daysInWeek * (cellSize + cellGap) + 10;

		g.append("text")
			.attr("x", legendX - 30)
			.attr("y", legendY + cellSize / 2)
			.attr("dominant-baseline", "middle")
			.attr("font-size", "10px")
			.attr("fill", "hsl(var(--muted-foreground))")
			.text("Less");

		legendColors.forEach((item, i) => {
			g.append("rect")
				.attr("x", legendX + i * (cellSize + 2))
				.attr("y", legendY)
				.attr("width", cellSize)
				.attr("height", cellSize)
				.attr("rx", 2)
				.attr("fill", item.color)
				.attr("stroke", "hsl(var(--border))")
				.attr("stroke-width", 0.5);
		});

		g.append("text")
			.attr("x", legendX + legendColors.length * (cellSize + 2) + 5)
			.attr("y", legendY + cellSize / 2)
			.attr("dominant-baseline", "middle")
			.attr("font-size", "10px")
			.attr("fill", "hsl(var(--muted-foreground))")
			.text("More");
	}, [entries, habitIds, width, height]);

	return (
		<Card>
			<CardHeader className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 space-y-0 pb-2">
				<CardTitle>Activity Overview</CardTitle>
				<span className="text-sm text-muted-foreground">
					{totalCompletions} habits completed in the last year
				</span>
			</CardHeader>
			<CardContent className="p-0 sm:p-6 min-w-0">
				<div className="w-full min-w-0">
					<div className="relative w-full px-4 sm:px-0 group">
						<svg
							ref={svgRef}
							viewBox={`0 0 ${width} ${height}`}
							preserveAspectRatio="xMidYMid meet"
							style={{ width: "100%", height: "auto" }}
							className="block"
						/>
						<div
							ref={tooltipRef}
							className="absolute pointer-events-none opacity-0 bg-popover text-popover-foreground px-3 py-2 rounded-md shadow-md border transition-opacity whitespace-nowrap"
							style={{ zIndex: 1000 }}
						/>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
