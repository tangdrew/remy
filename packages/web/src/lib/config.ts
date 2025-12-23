// Client-side config (VITE_ prefix exposes to browser)
export const clientConfig = {
	hubUrl: import.meta.env.VITE_HUB_URL || "http://localhost:3000",
	clientId: import.meta.env.VITE_CLIENT_ID || "web-client",
};

// Server-side config (for API routes only)
export const serverConfig = {
	hubUrl: process.env.REMY_HUB_URL || "http://localhost:3000",
	clientId: process.env.REMY_CLIENT_ID || "web-client",
	clientSecret: process.env.REMY_CLIENT_SECRET || "",
};
