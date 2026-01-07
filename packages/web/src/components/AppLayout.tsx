/**
 * AppLayout component
 * Provides consistent layout structure with sidebar navigation and main content area
 * Used as a wrapper for all main application routes
 */

import { useState } from "react";
import { ChevronLeft, ChevronRight, Menu } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { cn } from "../lib/utils";
import { Navigation } from "./Navigation";
import { Header } from "./Header";
import { Button } from "./ui/button";
import { useMediaQuery } from "../hooks/use-media-query";
import { useHubEvents } from "../hooks/useHubEvents";

interface AppLayoutProps {
  children: React.ReactNode;
  className?: string;
}

export function AppLayout({ children, className }: AppLayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isDesktop = useMediaQuery("(min-width: 768px)");

  // Connect to hub events to ensure client appears in topology
  useHubEvents();

  return (
    <div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setMobileOpen(false);
          }}
          role="button"
          tabIndex={0}
        />
      )}

      {/* Sidebar - Navigation */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 h-full border-r border-border/40 bg-card/30 transition-all duration-300 ease-in-out flex flex-col",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          "md:relative md:translate-x-0",
          collapsed ? "md:w-[60px]" : "md:w-[240px]",
          "w-[240px]"
        )}
      >
        {/* Branding */}
        <div
          className={cn(
            "h-12 flex items-center border-b border-border/40",
            collapsed ? "justify-center px-2" : "justify-between px-4"
          )}
        >
          <Link
            to="/"
            className={cn(
              "flex items-center gap-2 font-semibold text-sm tracking-tight hover:opacity-80 transition-opacity",
              collapsed && "md:hidden"
            )}
          >
            <div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            </div>
            <span>Remy</span>
          </Link>

          {/* Icon only branding for collapsed state */}
          <Link
            to="/"
            className={cn(
              "hidden hover:opacity-80 transition-opacity",
              collapsed && "md:flex items-center justify-center"
            )}
          >
            <div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            </div>
          </Link>

          {/* Desktop Toggle Button */}
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "hidden md:flex h-6 w-6 text-muted-foreground hover:text-foreground",
              !collapsed && "ml-auto"
            )}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </Button>
        </div>

        {/* Navigation links */}
        <div className="flex-1 overflow-y-auto py-2">
          <Navigation
            collapsed={collapsed && isDesktop}
            onNavigate={() => setMobileOpen(false)}
          />
        </div>
      </aside>

      {/* Main content area */}
      <main
        className={cn(
          "flex-1 flex flex-col h-full overflow-hidden bg-background relative z-0 min-w-0",
          className
        )}
      >
        {/* Header */}
        <Header className="hidden md:flex bg-background/80 backdrop-blur border-b border-border/40" />

        {/* Mobile Header */}
        <div className="md:hidden h-14 border-b border-border/40 flex items-center px-4 shrink-0 bg-card/30">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setMobileOpen(true)}
            className="mr-2 -ml-2"
          >
            <Menu className="w-5 h-5" />
          </Button>
          <Link
            to="/"
            className="font-semibold text-sm tracking-tight flex items-center gap-2 hover:opacity-80 transition-opacity"
          >
            <div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            </div>
            Remy
          </Link>
        </div>

        <div className="flex-1 overflow-hidden relative flex flex-col">
          {children}
        </div>
      </main>
    </div>
  );
}
