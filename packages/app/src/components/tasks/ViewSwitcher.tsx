/**
 * ViewSwitcher - Toggle between different task views
 */

import { List } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface ViewSwitcherProps {
	view: "list";
	onViewChange: (view: "list") => void;
}

export function ViewSwitcher({ view, onViewChange }: ViewSwitcherProps) {
	return (
		<Tabs value={view} onValueChange={(v) => onViewChange(v as "list")}>
			<TabsList>
				<TabsTrigger value="list" className="gap-2">
					<List className="h-4 w-4" />
					List
				</TabsTrigger>
			</TabsList>
		</Tabs>
	);
}
