/**
 * Index route - Dashboard/Welcome view with navigation
 * Uses client-only rendering because TanStack DB hooks don't support SSR
 */

import { createFileRoute, Link } from "@tanstack/react-router";
import { Calendar, MessageSquare, Network, Users } from "lucide-react";
import { AppLayout } from "../components/AppLayout";
import { Header } from "../components/Header";

export const Route = createFileRoute("/")({
	component: IndexRoute,
	// Disable SSR for this route since TanStack DB requires client-side rendering
	ssr: false,
});

function IndexRoute() {
	return (
		<AppLayout>
			{/* Header */}
			<Header className="bg-background/80 backdrop-blur border-b border-border/40" />

			{/* Dashboard Content */}
			<div className="flex-1 overflow-auto">
				<div className="max-w-4xl mx-auto p-8 space-y-8">
					{/* Welcome Section */}
					<div className="space-y-2">
						<h1 className="text-3xl font-bold tracking-tight">
							Welcome to Remy
						</h1>
						<p className="text-muted-foreground">
							Your personal agent coordination system
						</p>
					</div>

					{/* Quick Links */}
					<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
						<QuickLinkCard
							to="/threads"
							icon={MessageSquare}
							title="Threads"
							description="View and manage conversation threads"
						/>
						<QuickLinkCard
							to="/workers"
							icon={Users}
							title="Workers"
							description="Monitor and manage worker agents"
						/>
						<QuickLinkCard
							to="/schedules"
							icon={Calendar}
							title="Schedules"
							description="Configure cron schedules and jobs"
						/>
						<QuickLinkCard
							to="/topology"
							icon={Network}
							title="Topology"
							description="Visualize system architecture"
						/>
					</div>
				</div>
			</div>
		</AppLayout>
	);
}

interface QuickLinkCardProps {
	to: string;
	icon: React.ComponentType<{ className?: string }>;
	title: string;
	description: string;
}

function QuickLinkCard({
	to,
	icon: Icon,
	title,
	description,
}: QuickLinkCardProps) {
	return (
		<Link
			to={to}
			className="group p-6 rounded-lg border border-border/40 bg-card/30 hover:bg-card/50 hover:border-border/60 transition-all duration-200"
		>
			<div className="flex items-start gap-4">
				<div className="p-2 rounded-md bg-primary/10 group-hover:bg-primary/20 transition-colors">
					<Icon className="w-5 h-5 text-primary" />
				</div>
				<div className="flex-1 space-y-1">
					<h3 className="font-semibold text-foreground group-hover:text-primary transition-colors">
						{title}
					</h3>
					<p className="text-sm text-muted-foreground">{description}</p>
				</div>
			</div>
		</Link>
	);
}
