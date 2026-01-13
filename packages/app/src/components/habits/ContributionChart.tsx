/**
 * ContributionChart - GitHub-style heatmap showing habit activity
 */

import * as d3 from "d3";
import { addDays, format, startOfWeek, subDays } from "date-fns";
import { useEffect, useRef, useState } from "react";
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
	const [dimensions, setDimensions] = useState({ width: 800, height: 140 });

	useEffect(() => {
		const handleResize = () => {
			const container = svgRef.current?.parentElement;
			if (container) {
				setDimensions({
					width: container.clientWidth,
					height: 140,
				});
			}
		};

		handleResize();
		window.addEventListener("resize", handleResize);
		return () => window.removeEventListener("resize", handleResize);
	}, []);

	useEffect(() => {
		if (!svgRef.current || !tooltipRef.current) return;
		if (dimensions.width === 0) return;

		const svg = d3.select(svgRef.current);
		const tooltip = d3.select(tooltipRef.current);

		// Clear previous content
		svg.selectAll("*").remove();

		// Configuration
		const cellSize = 12;
		const cellGap = 3;
		const weekCount = 52;
		const daysInWeek = 7;

		// Filter entries if habitIds provided
		const filteredEntries = habitIds
			? entries.filter((e) => habitIds.includes(e.habitId))
			: entries;

		// Generate data for last 52 weeks
		const today = new Date();
		const startDate = startOfWeek(subDays(today, weekCount * 7));

		const data: DayData[] = [];
		for (let week = 0; week < weekCount; week++) {
			for (let day = 0; day < daysInWeek; day++) {
				const date = addDays(startDate, week * 7 + day);
				const dateStr = format(date, "yyyy-MM-dd");

				// Count completed entries for this date
				const dayEntries = filteredEntries.filter((e) => e.date === dateStr);
				const count = dayEntries.filter((e) => {
					return typeof e.completed === "boolean"
						? e.completed
						: e.completed > 0;
				}).length;

				data.push({
					date: dateStr,
					count,
					formattedDate: format(date, "MMM d, yyyy"),
				});
			}
		}

		// Color scale
		const maxCount = Math.max(...data.map((d) => d.count), 1);
		const colorScale = d3
			.scaleLinear<string>()
			.domain([0, maxCount])
			.range(["hsl(var(--muted))", "hsl(var(--primary))"]);

		// Create grid
		const g = svg.append("g").attr("transform", `translate(30, 20)`);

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
				.attr("fill", d.count === 0 ? "hsl(var(--muted))" : colorScale(d.count))
				.attr("stroke", "hsl(var(--border))")
				.attr("stroke-width", 0.5)
				.style("cursor", "pointer")
				.on("mouseenter", function (event) {
					d3.select(this)
						.attr("stroke", "hsl(var(--foreground))")
						.attr("stroke-width", 2);

					tooltip
						.style("opacity", 1)
						.style("left", `${event.pageX + 10}px`)
						.style("top", `${event.pageY - 28}px`)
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
	}, [entries, habitIds, dimensions]);

	return (
		<Card>
			<CardHeader>
				<CardTitle>Activity Overview</CardTitle>
			</CardHeader>
			<CardContent>
				<div className="relative">
					<svg
						ref={svgRef}
						width={dimensions.width}
						height={dimensions.height}
						className="overflow-visible"
					/>
					<div
						ref={tooltipRef}
						className="absolute pointer-events-none opacity-0 bg-popover text-popover-foreground px-3 py-2 rounded-md shadow-md border transition-opacity"
						style={{ zIndex: 1000 }}
					/>
				</div>
			</CardContent>
		</Card>
	);
}
