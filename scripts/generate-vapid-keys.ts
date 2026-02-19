/**
 * Generate VAPID keys for Web Push Notifications
 *
 * Run: bun scripts/generate-vapid-keys.ts
 *
 * Add the output to your .env file.
 */

import webpush from "web-push";

const vapidKeys = webpush.generateVAPIDKeys();

console.log("Add these to your .env file:\n");
console.log(`VAPID_PUBLIC_KEY=${vapidKeys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${vapidKeys.privateKey}`);
console.log(`VAPID_EMAIL=mailto:you@example.com`);
