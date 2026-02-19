/**
 * Server-side Push Notification Service
 *
 * Manages push subscriptions (stored as JSON in the settings table)
 * and sends Web Push notifications via the web-push library.
 */

import webpush from "web-push";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/instance";
import { settings } from "@/db/schema";
import { SETTING_KEYS } from "@/types/settings";

export interface PushSubscriptionData {
	id: string;
	endpoint: string;
	keys: {
		p256dh: string;
		auth: string;
	};
	createdAt: string;
	userAgent?: string;
}

export interface PushPayload {
	title: string;
	body: string;
	url?: string;
	icon?: string;
	tag?: string;
}

/**
 * Check if VAPID environment variables are configured
 */
export function isPushConfigured(): boolean {
	return !!(
		process.env.VAPID_PUBLIC_KEY &&
		process.env.VAPID_PRIVATE_KEY &&
		process.env.VAPID_EMAIL
	);
}

/**
 * Get the VAPID public key for client subscription
 */
export function getVapidPublicKey(): string | null {
	return process.env.VAPID_PUBLIC_KEY || null;
}

/**
 * Load all subscriptions from the settings table
 */
async function loadSubscriptions(): Promise<PushSubscriptionData[]> {
	const db = getDb();
	const [row] = await db
		.select()
		.from(settings)
		.where(eq(settings.key, SETTING_KEYS.PUSH_SUBSCRIPTIONS))
		.limit(1);

	if (!row?.value) return [];
	return (row.value as PushSubscriptionData[]) || [];
}

/**
 * Save subscriptions to the settings table
 */
async function saveSubscriptions(
	subs: PushSubscriptionData[],
): Promise<void> {
	const db = getDb();
	await db
		.insert(settings)
		.values({
			key: SETTING_KEYS.PUSH_SUBSCRIPTIONS,
			value: subs as unknown as Record<string, unknown>,
			updated_at: new Date().toISOString(),
		})
		.onConflictDoUpdate({
			target: settings.key,
			set: {
				value: subs as unknown as Record<string, unknown>,
				updated_at: new Date().toISOString(),
			},
		});
}

/**
 * Send a push notification to all subscriptions
 *
 * Fire-and-forget — never throws. Automatically removes expired subscriptions.
 */
export async function sendPushNotification(
	payload: PushPayload,
): Promise<{ sent: number; failed: number }> {
	if (!isPushConfigured()) {
		console.log("[push] Skipping send — VAPID not configured");
		return { sent: 0, failed: 0 };
	}

	const subs = await loadSubscriptions();
	if (subs.length === 0) {
		console.log("[push] Skipping send — no subscriptions");
		return { sent: 0, failed: 0 };
	}

	console.log(`[push] Sending to ${subs.length} subscription(s): ${payload.title}`);
	for (const sub of subs) {
		console.log(`[push]   → ${sub.endpoint.slice(0, 80)}... (${sub.userAgent?.slice(0, 40) || "no-ua"})`);
	}

	webpush.setVapidDetails(
		process.env.VAPID_EMAIL!,
		process.env.VAPID_PUBLIC_KEY!,
		process.env.VAPID_PRIVATE_KEY!,
	);

	const expiredEndpoints: string[] = [];
	let failedCount = 0;
	const payloadStr = JSON.stringify(payload);

	await Promise.allSettled(
		subs.map(async (sub) => {
			try {
				const result = await webpush.sendNotification(
					{
						endpoint: sub.endpoint,
						keys: sub.keys,
					},
					payloadStr,
				);
				console.log(`[push] ✓ ${sub.endpoint.slice(0, 60)}... → ${result.statusCode} ${result.headers?.location || ""}`);
			} catch (err: unknown) {
				failedCount++;
				const statusCode = (err as { statusCode?: number })?.statusCode;
				if (statusCode === 410 || statusCode === 404) {
					// Subscription expired or invalid — mark for cleanup
					expiredEndpoints.push(sub.endpoint);
					console.log(
						`[push] Subscription expired (${statusCode}): ${sub.endpoint.slice(0, 60)}...`,
					);
				} else {
					console.error(
						`[push] Failed to send to ${sub.endpoint.slice(0, 60)}...:`,
						err,
					);
				}
			}
		}),
	);

	// Clean up expired subscriptions
	if (expiredEndpoints.length > 0) {
		const cleaned = subs.filter(
			(s) => !expiredEndpoints.includes(s.endpoint),
		);
		await saveSubscriptions(cleaned);
		console.log(
			`[push] Cleaned ${expiredEndpoints.length} expired subscription(s)`,
		);
	}

	const sent = subs.length - failedCount;
	console.log(`[push] Sent ${sent}/${subs.length} notification(s)`);
	return { sent, failed: failedCount };
}
