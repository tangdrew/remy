import { TanStackDevtools } from "@tanstack/react-devtools";
import {
	createRootRoute,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

// Import CSS with ?url for proper handling in head()
import appCss from "../styles.css?url";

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
		<div className="flex h-screen w-full overflow-hidden">
			{/* Route content (index.tsx handles layout) */}
			<Outlet />

			{/* DevTools */}
			<TanStackRouterDevtools position="bottom-right" />
			<TanStackDevtools />
		</div>
	);
}
