/**
 * Service Worker for Web Push Notifications
 *
 * Handles push events and notification clicks.
 * No caching — this SW is only for push notifications.
 */

self.addEventListener("install", (event) => {
	self.skipWaiting();
});

self.addEventListener("activate", (event) => {
	event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
	console.log("[sw] Push event received:", event.data?.text());
	if (!event.data) return;

	let payload;
	try {
		payload = event.data.json();
	} catch {
		payload = { title: "Remy", body: event.data.text() };
	}

	const { title = "Remy", body = "", icon = "/favicon.ico", url = "/", tag = "remy-default" } = payload;

	event.waitUntil(
		self.registration.showNotification(title, {
			body,
			icon,
			tag,
			data: { url },
		}),
	);
});

self.addEventListener("notificationclick", (event) => {
	event.notification.close();

	const url = event.notification.data?.url || "/";

	event.waitUntil(
		self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
			// Focus an existing window if one is open
			for (const client of clients) {
				if (client.url.includes(self.location.origin) && "focus" in client) {
					client.navigate(url);
					return client.focus();
				}
			}
			// Otherwise open a new window
			return self.clients.openWindow(url);
		}),
	);
});
