import { TanStackDevtools } from "@tanstack/react-devtools";
import {
	createRootRoute,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { Toaster } from "sonner";
import { AppLayout } from "@/components/AppLayout";
import { ZeroProvider } from "@/store/zero";

// Import CSS with ?url for proper handling in head()
import appCss from "../styles.css?url";

// Show devtools only in dev mode unless explicitly disabled via VITE_DEVTOOLS=false
const showDevTools = import.meta.env.DEV && import.meta.env.VITE_DEVTOOLS !== "false";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: "Remy" },
		],
		links: [{ rel: "stylesheet", href: appCss }],
	}),
	shellComponent: RootDocument,
	component: RootComponent,
});

/**
 * Shell component - renders the HTML document structure
 * This runs during SSR and must include Scripts for client hydration
 */
function RootDocument({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en" className="dark">
			<head>
				<HeadContent />
			</head>
			<body className="bg-background text-foreground">
				{children}
				<Scripts />
			</body>
		</html>
	);
}

function RootComponent() {
	return (
		<ZeroProvider>
			<div className="h-screen w-screen overflow-hidden">
				<AppLayout>
					{/* Route content */}
					<Outlet />
				</AppLayout>

				{/* Toast notifications */}
				<Toaster theme="dark" position="bottom-right" richColors />

				{/* DevTools - only in development mode with VITE_DEVTOOLS not disabled */}
				{showDevTools && (
					<>
						<TanStackRouterDevtools position="bottom-right" />
						<TanStackDevtools />
					</>
				)}
			</div>
		</ZeroProvider>
	);
}
