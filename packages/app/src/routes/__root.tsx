import { TanStackDevtools } from "@tanstack/react-devtools";
import {
	createRootRouteWithContext,
	HeadContent,
	Outlet,
	Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { AppLayout } from "../components/layout/AppLayout";
import { ThemeProvider } from "../components/ThemeProvider";
import { ZeroInit } from "../store/zero";
import type { RouterContext } from "../router";

import appCss from "../styles.css?url";

// Get Zero cache URL for preconnect
const ZERO_CACHE_URL =
	import.meta.env.VITE_ZERO_CACHE_URL || "http://localhost:4848";

/**
 * Root route with typed context
 * Following ztunes pattern: use createRootRouteWithContext for type-safe Zero access
 */
export const Route = createRootRouteWithContext<RouterContext>()({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1",
			},
			{
				title: "Remy",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: appCss,
			},
			// Preconnect to Zero cache for faster initial sync
			{
				rel: "preconnect",
				href: ZERO_CACHE_URL,
			},
		],
	}),

	component: RootComponent,
});

/**
 * Root component - renders the app with providers
 *
 * Following ztunes pattern:
 * - ZeroInit wraps the app to initialize Zero and update router context
 * - This enables route loaders to access Zero for preloading
 */
function RootComponent() {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<HeadContent />
			</head>
			<body>
				<ThemeProvider
					attribute="class"
					defaultTheme="system"
					enableSystem
					disableTransitionOnChange
				>
					<ZeroInit>
						<AppLayout>
							<Outlet />
						</AppLayout>
						<TanStackDevtools
							config={{
								position: "bottom-right",
							}}
							plugins={[
								{
									name: "Tanstack Router",
									render: <TanStackRouterDevtoolsPanel />,
								},
							]}
						/>
					</ZeroInit>
				</ThemeProvider>
				<Scripts />
			</body>
		</html>
	);
}
