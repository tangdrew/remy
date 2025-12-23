import { serverConfig } from "./config";

export async function sendCommand(command: object) {
	const res = await fetch(
		`${serverConfig.hubUrl}/clients/${serverConfig.clientId}/commands`,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(command),
		},
	);
	if (!res.ok) throw new Error(`Hub error: ${res.status}`);
	return res.json();
}

export async function fetchThreads() {
	const res = await fetch(
		`${serverConfig.hubUrl}/clients/${serverConfig.clientId}/threads`,
	);
	if (!res.ok) throw new Error(`Hub error: ${res.status}`);
	return res.json();
}

export async function fetchMessages(threadId: string) {
	const res = await fetch(
		`${serverConfig.hubUrl}/threads/${threadId}/messages`,
	);
	if (!res.ok) throw new Error(`Hub error: ${res.status}`);
	return res.json();
}

export function getEventsUrl(clientId?: string) {
	return `${serverConfig.hubUrl}/clients/${clientId || serverConfig.clientId}/events`;
}
