/**
 * Client-side hook for Web Push Notifications
 *
 * Manages service worker registration, permission requests,
 * push subscription, and unsubscription.
 *
 * Subscription data is stored via Zero (settings table), not custom API endpoints.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PushSubscriptionData } from "@/services/push-notifications";
import { useSettings } from "@/hooks/use-settings";
import { SETTING_KEYS } from "@/types/settings";

type PermissionState =
	| "prompt"
	| "granted"
	| "denied"
	| "unsupported"
	| "unconfigured";

interface PushNotificationsState {
	/** Current notification permission state */
	permission: PermissionState;
	/** Whether this device is subscribed for push */
	isSubscribed: boolean;
	/** Whether an operation is in progress */
	isLoading: boolean;
	/** Last error message */
	error: string | null;
	/** Subscribe this device for push notifications */
	subscribe: () => Promise<void>;
	/** Unsubscribe this device from push notifications */
	unsubscribe: () => Promise<void>;
	/** Send a test notification */
	sendTest: () => Promise<void>;
}

/**
 * Convert a base64 URL string to a Uint8Array (for applicationServerKey)
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
	const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
	const base64 = (base64String + padding)
		.replace(/-/g, "+")
		.replace(/_/g, "/");

	const rawData = atob(base64);
	const outputArray = new Uint8Array(rawData.length);
	for (let i = 0; i < rawData.length; i++) {
		outputArray[i] = rawData.charCodeAt(i);
	}
	return outputArray;
}

export function usePushNotifications(): PushNotificationsState {
	const { getSetting, updateSetting } = useSettings();
	const [permission, setPermission] = useState<PermissionState>("prompt");
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [localEndpoint, setLocalEndpoint] = useState<string | null>(null);

	// Read subscriptions from Zero settings
	const subscriptions = useMemo(() => {
		const value = getSetting(SETTING_KEYS.PUSH_SUBSCRIPTIONS);
		return (value as PushSubscriptionData[] | null) ?? [];
	}, [getSetting]);

	// Check if this device's endpoint is in the subscriptions list
	const isSubscribed = useMemo(() => {
		if (!localEndpoint) return false;
		return subscriptions.some((s) => s.endpoint === localEndpoint);
	}, [subscriptions, localEndpoint]);

	// Check initial state on mount
	useEffect(() => {
		if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
			setPermission("unsupported");
			return;
		}

		// Check browser permission
		setPermission(
			Notification.permission as "prompt" | "granted" | "denied",
		);

		// Check if we have an active push subscription in the browser
		navigator.serviceWorker.ready
			.then((reg) => reg.pushManager.getSubscription())
			.then((sub) => {
				if (sub) {
					setLocalEndpoint(sub.endpoint);
				}
			})
			.catch(() => {
				// SW not ready yet
			});

		// Check if server has VAPID configured
		fetch("/api/push/vapid-key")
			.then((r) => {
				if (r.status === 503) {
					setPermission("unconfigured");
				}
			})
			.catch(() => {
				// Network error — leave as is
			});
	}, []);

	const subscribe = useCallback(async () => {
		setIsLoading(true);
		setError(null);

		try {
			// Get VAPID key from server (env var, not DB data)
			const keyRes = await fetch("/api/push/vapid-key");
			if (keyRes.status === 503) {
				setPermission("unconfigured");
				throw new Error("Push notifications not configured on server");
			}
			if (!keyRes.ok) {
				throw new Error("Failed to fetch VAPID key");
			}
			const { vapidPublicKey } = (await keyRes.json()) as {
				vapidPublicKey: string;
			};

			// Register service worker
			const registration = await navigator.serviceWorker.register(
				"/sw.js",
			);
			await navigator.serviceWorker.ready;

			// Request notification permission
			const perm = await Notification.requestPermission();
			setPermission(perm as PermissionState);

			if (perm !== "granted") {
				throw new Error("Notification permission denied");
			}

			// Subscribe to push via browser PushManager
			const subscription = await registration.pushManager.subscribe({
				userVisibleOnly: true,
				applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
					.buffer as ArrayBuffer,
			});

			const subJson = subscription.toJSON();
			setLocalEndpoint(subJson.endpoint!);

			// Save subscription to settings via Zero (dedup by endpoint)
			const existing = subscriptions.filter(
				(s) => s.endpoint !== subJson.endpoint,
			);
			const newSub: PushSubscriptionData = {
				id: crypto.randomUUID(),
				endpoint: subJson.endpoint!,
				keys: {
					p256dh: subJson.keys!.p256dh!,
					auth: subJson.keys!.auth!,
				},
				createdAt: new Date().toISOString(),
				userAgent: navigator.userAgent,
			};
			updateSetting(SETTING_KEYS.PUSH_SUBSCRIPTIONS, [
				...existing,
				newSub,
			]);
		} catch (err) {
			const msg = err instanceof Error ? err.message : "Unknown error";
			setError(msg);
			console.error("[push] Subscribe error:", msg);
		} finally {
			setIsLoading(false);
		}
	}, [subscriptions, updateSetting]);

	const unsubscribe = useCallback(async () => {
		setIsLoading(true);
		setError(null);

		try {
			const registration = await navigator.serviceWorker.ready;
			const subscription =
				await registration.pushManager.getSubscription();

			if (subscription) {
				// Remove from settings via Zero
				const filtered = subscriptions.filter(
					(s) => s.endpoint !== subscription.endpoint,
				);
				updateSetting(SETTING_KEYS.PUSH_SUBSCRIPTIONS, filtered);

				// Then unsubscribe locally in the browser
				await subscription.unsubscribe();
				setLocalEndpoint(null);
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : "Unknown error";
			setError(msg);
			console.error("[push] Unsubscribe error:", msg);
		} finally {
			setIsLoading(false);
		}
	}, [subscriptions, updateSetting]);

	const sendTest = useCallback(async () => {
		setError(null);

		try {
			const res = await fetch("/api/push/test", { method: "POST" });
			if (!res.ok) {
				throw new Error("Failed to send test notification");
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : "Unknown error";
			setError(msg);
		}
	}, []);

	return {
		permission,
		isSubscribed,
		isLoading,
		error,
		subscribe,
		unsubscribe,
		sendTest,
	};
}
