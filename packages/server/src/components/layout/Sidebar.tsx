/**
 * Sidebar component
 * Navigation sidebar with Linear-inspired minimal design
 */

import { Link, useRouterState } from '@tanstack/react-router'
import {
  Calendar,
  CheckSquare,
  MessageSquare,
  Network,
  Settings,
  Target,
  Users,
} from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}

const navItems: NavItem[] = [
  { to: '/threads', label: 'Threads', icon: MessageSquare },
  { to: '/tasks', label: 'Tasks', icon: CheckSquare },
  { to: '/habits', label: 'Habits', icon: Target },
  { to: '/workers', label: 'Workers', icon: Users },
  { to: '/schedules', label: 'Schedules', icon: Calendar },
  { to: '/topology', label: 'Topology', icon: Network },
  { to: '/settings', label: 'Settings', icon: Settings },
]

interface SidebarProps {
  collapsed?: boolean
  onNavigate?: () => void
}

export function Sidebar({ collapsed, onNavigate }: SidebarProps) {
  const router = useRouterState()
  const currentPath = router.location.pathname

  return (
    <TooltipProvider delayDuration={0}>
      <nav className={cn('flex flex-col gap-1 p-2', collapsed && 'items-center')}>
        {navItems.map((item) => {
          const Icon = item.icon
          const isActive = currentPath === item.to || currentPath.startsWith(`${item.to}/`)

          const link = (
            <Link
              to={item.to}
              onClick={onNavigate}
              className={cn(
                'flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors',
                'focus:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                isActive
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent/50',
                collapsed ? 'justify-center px-2 w-full' : 'w-full'
              )}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          )

          if (collapsed) {
            return (
              <Tooltip key={item.to}>
                <TooltipTrigger asChild>{link}</TooltipTrigger>
                <TooltipContent side="right">{item.label}</TooltipContent>
              </Tooltip>
            )
          }

          return (
            <div key={item.to} className="w-full">
              {link}
            </div>
          )
        })}
      </nav>
    </TooltipProvider>
  )
}
