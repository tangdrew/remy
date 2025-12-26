import { TanStackDevtools } from "@tanstack/react-devtools";
import { createRootRoute, Outlet } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";

export const Route = createRootRoute({
	component: RootComponent,
});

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
