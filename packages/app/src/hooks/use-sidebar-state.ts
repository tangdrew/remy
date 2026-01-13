import { useEffect, useState } from "react";

const SIDEBAR_STORAGE_KEY = "sidebar-collapsed";

export function useSidebarState() {
	const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
		if (typeof window === "undefined") return false;
		const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
		return stored === "true";
	});

	useEffect(() => {
		localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isCollapsed));
	}, [isCollapsed]);

	return [isCollapsed, setIsCollapsed] as const;
}
