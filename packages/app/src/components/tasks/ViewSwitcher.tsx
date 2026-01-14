/**
 * ViewSwitcher - Toggle between Board and List views
 */

import { LayoutGrid, List } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface ViewSwitcherProps {
	view: "board" | "list";
	onViewChange: (view: "board" | "list") => void;
}

export function ViewSwitcher({ view, onViewChange }: ViewSwitcherProps) {
	return (
		<Tabs
			value={view}
			onValueChange={(v) => onViewChange(v as "board" | "list")}
		>
			<TabsList>
				<TabsTrigger value="list" className="gap-2">
					<List className="h-4 w-4" />
					List
				</TabsTrigger>
				<TabsTrigger value="board" className="gap-2">
					<LayoutGrid className="h-4 w-4" />
					Board
				</TabsTrigger>
			</TabsList>
		</Tabs>
	);
}
