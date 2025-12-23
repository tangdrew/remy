import { createRootRoute, Outlet } from "@tanstack/react-router";
import { HubConnection } from "@/components/HubConnection";
import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import { StoreProvider } from "@/store";

export const Route = createRootRoute({
	component: RootLayout,
});

function RootLayout() {
	return (
		<StoreProvider>
			<HubConnection />
			<div className="flex h-screen">
				<Sidebar />
				<div className="flex-1 flex flex-col">
					<Header />
					<main className="flex-1 overflow-auto">
						<Outlet />
					</main>
				</div>
			</div>
		</StoreProvider>
	);
}
