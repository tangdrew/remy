/**
 * AppLayout component
 * Main application shell with sidebar and header
 * Linear-inspired minimal design with dark theme
 */

import { Link } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, Menu } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { CommandPalette } from '@/components/command/CommandPalette'
import { cn } from '@/lib/utils'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

interface AppLayoutProps {
  children: React.ReactNode
  className?: string
}

export function AppLayout({ children, className }: AppLayoutProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  // Simple media query check (could be improved with a hook)
  const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768

  return (
    <div className="flex h-screen w-full bg-background text-foreground overflow-hidden">
      {/* Command Palette (Cmd+K) */}
      <CommandPalette />
      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setMobileOpen(false)
          }}
          tabIndex={0}
          aria-label="Close sidebar"
        />
      )}

      {/* Sidebar - Navigation */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 h-full border-r border-border/40 bg-card/30 transition-all duration-300 ease-in-out flex flex-col',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          'md:relative md:translate-x-0',
          collapsed ? 'md:w-[60px]' : 'md:w-[240px]',
          'w-[240px]'
        )}
      >
        {/* Branding */}
        <div
          className={cn(
            'h-12 flex items-center border-b border-border/40',
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          )}
        >
          <Link
            to="/"
            className={cn(
              'flex items-center gap-2 font-semibold text-sm tracking-tight hover:opacity-80 transition-opacity',
              collapsed && 'md:hidden'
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
              'hidden hover:opacity-80 transition-opacity',
              collapsed && 'md:flex items-center justify-center'
            )}
          >
            <div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
            </div>
          </Link>

          {/* Desktop Toggle Button */}
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn(
              'hidden md:flex h-6 w-6 text-muted-foreground hover:text-foreground',
              !collapsed && 'ml-auto'
            )}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </Button>
        </div>

        {/* Navigation links */}
        <div className="flex-1 overflow-y-auto py-2">
          <Sidebar collapsed={collapsed && isDesktop} onNavigate={() => setMobileOpen(false)} />
        </div>
      </aside>

      {/* Main content area */}
      <main
        className={cn(
          'flex-1 flex flex-col h-full overflow-hidden bg-background relative z-0 min-w-0',
          className
        )}
      >
        {/* Desktop Header */}
        <Header className="hidden md:flex" />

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

        {/* Page content */}
        <div className="flex-1 overflow-hidden relative flex flex-col">{children}</div>
      </main>
    </div>
  )
}
