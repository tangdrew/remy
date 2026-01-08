import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";

export const Route = createFileRoute("/tasks/")({
	component: TasksIndex,
	// Disable SSR for this route since Zero requires client-side rendering
	ssr: false,
});

function TasksIndex() {
	const navigate = useNavigate();
	const isMobile = !useMediaQuery("(min-width: 768px)");

	useEffect(() => {
		if (!isMobile) {
			navigate({ to: "/tasks/today", replace: true });
		}
	}, [isMobile, navigate]);

	return null;
}
