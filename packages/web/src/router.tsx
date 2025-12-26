import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

export function getRouter() {
	return createRouter({
		routeTree,
		defaultPreload: "intent",
	});
}

export const router = getRouter();

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}
