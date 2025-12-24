/**
 * AppShell - Main application layout with LiveStore provider
 * 
 * This component is lazy-loaded to prevent SSR from evaluating
 * LiveStore-dependent code.
 */

import type { ReactNode } from "react";
import { Header } from "@/components/layout/Header";
import { Sidebar } from "@/components/layout/Sidebar";
import { StoreProvider } from "@/store";

interface AppShellProps {
	children: ReactNode;
}

export default function AppShell({ children }: AppShellProps) {
	return (
		<StoreProvider>
			<div className="flex h-screen">
				<Sidebar />
				<div className="flex-1 flex flex-col">
					<Header />
					<main className="flex-1 overflow-auto">
						{children}
					</main>
				</div>
			</div>
		</StoreProvider>
	);
}
