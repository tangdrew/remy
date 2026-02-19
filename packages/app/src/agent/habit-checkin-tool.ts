/**
 * Habit Check-In Tool - Interactive card for daily habit tracking
 *
 * Creates a habit_checkin tool that the agent calls with structured habit data.
 * When invoked, it:
 * 1. Sets the thread to "waiting" state
 * 2. Sends a push notification
 * 3. Returns success (agent stops)
 *
 * The user sees a HabitCheckInCard rendered inline in the chat,
 * submits their responses, and the agent resumes to log entries.
 *
 * Follows the same pattern as thread-control.ts (request_user_input).
 */

import { Type } from "@sinclair/typebox";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { threads } from "@/db/schema";
import { sendPushNotification } from "@/services/push-notifications";
import type { PiToolDefinition } from "./worker-tools";

/**
 * Create habit check-in tools for agents
 *
 * @param threadId - Thread ID for state updates
 * @returns Array of Pi ToolDefinition objects
 */
export function createHabitCheckInTools(
	threadId: string,
): PiToolDefinition[] {
	const habitCheckInTool: PiToolDefinition = {
		name: "habit_checkin",
		label: "Habit Check-In",
		description: `Present an interactive habit check-in card to the user. Use this after gathering health data and calendar events to create a structured check-in.

The card will display:
- Auto-tracked habits with prefilled values (from Apple Health, Calendar, etc.)
- Manual habits that need user input (Done / Not Done / Skip)

IMPORTANT: After calling this tool, STOP and wait. The thread will be paused until the user submits their responses. Do not continue with other actions.

The user's response will be a JSON object with their check-in entries that you should then log using habit_log.`,
		parameters: Type.Object({
			date: Type.String({
				description: "Date for the check-in in YYYY-MM-DD format",
			}),
			habits: Type.Array(
				Type.Object({
					habit_id: Type.String({ description: "Habit ID" }),
					name: Type.String({ description: "Habit display name" }),
					tracking_type: Type.Union(
						[Type.Literal("boolean"), Type.Literal("numeric")],
						{ description: "Type of tracking" },
					),
					target_value: Type.Optional(
						Type.Number({ description: "Target value for numeric habits" }),
					),
					unit: Type.Optional(
						Type.String({ description: "Unit for numeric habits" }),
					),
					prefilled: Type.Optional(
						Type.Boolean({
							description: "Whether auto-tracked data is available",
						}),
					),
					prefilled_value: Type.Optional(
						Type.Union([Type.Boolean(), Type.Number()], {
							description: "Auto-detected value",
						}),
					),
					prefilled_source: Type.Optional(
						Type.String({
							description:
								'Source of prefilled data (e.g. "Apple Health", "Google Calendar")',
						}),
					),
					suggested_value: Type.Optional(
						Type.Number({ description: "Suggested numeric value" }),
					),
				}),
				{ description: "List of habits to check in" },
			),
			summary: Type.Optional(
				Type.String({
					description:
						"Brief day summary for card header (e.g. '8.2k steps, 35 min exercise')",
				}),
			),
		}),
		execute: async (_toolCallId, params) => {
			try {
				const { date, habits, summary } = params as {
					date: string;
					habits: Array<{
						habit_id: string;
						name: string;
						tracking_type: string;
						prefilled?: boolean;
						prefilled_value?: boolean | number;
						prefilled_source?: string;
					}>;
					summary?: string;
				};

				console.log(
					`[habit-checkin] Setting thread ${threadId} to waiting state for ${habits.length} habits on ${date}`,
				);

				// Set thread to waiting state
				const db = getDb();
				const [thread] = await db
					.select()
					.from(threads)
					.where(eq(threads.id, threadId))
					.limit(1);

				if (!thread) {
					throw new Error(`Thread ${threadId} not found`);
				}

				const prefilledCount = habits.filter((h) => h.prefilled).length;
				const manualCount = habits.length - prefilledCount;
				const waitingReason = `Daily habit check-in: ${prefilledCount} auto-tracked, ${manualCount} need input`;

				await db
					.update(threads)
					.set({
						status: "waiting",
						waiting_reason: waitingReason,
						waiting_type: "question",
						waiting_since: new Date().toISOString(),
						updated_at: new Date().toISOString(),
					})
					.where(eq(threads.id, threadId));

				// Send push notification
				const notifBody = summary
					? `${summary} - tap to check in`
					: `${habits.length} habits to review`;

				sendPushNotification({
					title: "Daily check-in ready",
					body: notifBody,
					url: `/chat/${threadId}`,
					tag: "habit-checkin",
				}).catch(console.error);

				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								success: true,
								threadId,
								waitingType: "question",
								reason: waitingReason,
								message:
									"Thread paused. The user will see an interactive habit check-in card. Wait for their response before proceeding. When they respond, parse the JSON and use habit_log for each entry.",
							}),
						},
					],
				};
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : "Unknown error";
				console.error(
					`[habit-checkin] Failed to create check-in for thread ${threadId}:`,
					errorMessage,
				);

				return {
					content: [
						{
							type: "text",
							text: JSON.stringify({
								success: false,
								error: `Failed to create habit check-in: ${errorMessage}`,
							}),
						},
					],
					isError: true,
				};
			}
		},
	};

	return [habitCheckInTool];
}
