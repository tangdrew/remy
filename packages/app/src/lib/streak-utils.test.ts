import { format, subDays } from "date-fns";
import { describe, expect, it } from "vitest";
import type { HabitEntry } from "../types/habit";
import {
	calculateStreak,
	getCompletionRate,
	getLongestStreak,
} from "./streak-utils";

describe("Streak Utils", () => {
	const today = format(new Date(), "yyyy-MM-dd");

	it("calculates current streak correctly", () => {
		const entries: HabitEntry[] = [
			{ id: "1", habitId: "h1", date: today, completed: true },
			{
				id: "2",
				habitId: "h1",
				date: format(subDays(new Date(), 1), "yyyy-MM-dd"),
				completed: true,
			},
			{
				id: "3",
				habitId: "h1",
				date: format(subDays(new Date(), 2), "yyyy-MM-dd"),
				completed: true,
			},
		];

		expect(calculateStreak(entries)).toBe(3);
	});

	it("returns 0 for empty entries", () => {
		expect(calculateStreak([])).toBe(0);
	});

	it("calculates longest streak correctly", () => {
		const entries: HabitEntry[] = [
			{
				id: "1",
				habitId: "h1",
				date: format(subDays(new Date(), 0), "yyyy-MM-dd"),
				completed: true,
			},
			{
				id: "2",
				habitId: "h1",
				date: format(subDays(new Date(), 1), "yyyy-MM-dd"),
				completed: false,
			},
			{
				id: "3",
				habitId: "h1",
				date: format(subDays(new Date(), 2), "yyyy-MM-dd"),
				completed: true,
			},
			{
				id: "4",
				habitId: "h1",
				date: format(subDays(new Date(), 3), "yyyy-MM-dd"),
				completed: true,
			},
			{
				id: "5",
				habitId: "h1",
				date: format(subDays(new Date(), 4), "yyyy-MM-dd"),
				completed: true,
			},
		];

		expect(getLongestStreak(entries)).toBe(3);
	});

	it("calculates completion rate correctly", () => {
		const entries: HabitEntry[] = [
			{ id: "1", habitId: "h1", date: today, completed: true },
			{
				id: "2",
				habitId: "h1",
				date: format(subDays(new Date(), 1), "yyyy-MM-dd"),
				completed: true,
			},
			{
				id: "3",
				habitId: "h1",
				date: format(subDays(new Date(), 2), "yyyy-MM-dd"),
				completed: false,
			},
		];

		// 2 out of 3 = 67%
		expect(getCompletionRate(entries, 3)).toBe(67);
	});

	it("handles quantity habits", () => {
		const entries: HabitEntry[] = [
			{ id: "1", habitId: "h1", date: today, completed: 30 },
			{
				id: "2",
				habitId: "h1",
				date: format(subDays(new Date(), 1), "yyyy-MM-dd"),
				completed: 45,
			},
			{
				id: "3",
				habitId: "h1",
				date: format(subDays(new Date(), 2), "yyyy-MM-dd"),
				completed: 0,
			},
		];

		expect(calculateStreak(entries)).toBe(2);
	});
});
