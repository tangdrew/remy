import { SidebarInset } from "@/components/ui/sidebar";

export function MainContent({ children }: { children: React.ReactNode }) {
	return <SidebarInset>{children}</SidebarInset>;
}
