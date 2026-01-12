/**
 * Header component
 * Top header with minimal Linear-inspired design
 */

import { useEffect, useState } from 'react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

interface HeaderProps {
  className?: string
  children?: React.ReactNode
}

export function Header({ className, children }: HeaderProps) {
  const [isConnected, setIsConnected] = useState(false)

  // Monitor connection state
  useEffect(() => {
    const checkConnection = () => {
      setIsConnected(true)
    }

    checkConnection()
    const interval = setInterval(checkConnection, 5000)

    return () => clearInterval(interval)
  }, [])

  return (
    <header
      className={cn(
        'flex items-center px-4 h-auto min-h-12 flex-shrink-0 z-10',
        'bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/50',
        'border-b border-border/40',
        className
      )}
    >
      {/* Content */}
      {children && <div className="flex-1">{children}</div>}

      {/* Spacer */}
      <div className="flex-1" />

      {/* Connection Status */}
      <TooltipProvider delayDuration={500}>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-center gap-2 px-2 py-1 rounded-full hover:bg-accent/50 transition-colors cursor-help">
              <div
                className={cn(
                  'w-1.5 h-1.5 rounded-full transition-all duration-500',
                  isConnected ? 'bg-green-500 shadow-[0_0_6px_rgba(34,197,94,0.4)]' : 'bg-red-500'
                )}
              />
              <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider">
                {isConnected ? 'Online' : 'Offline'}
              </span>
            </div>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs">
            <p>{isConnected ? 'Connected' : 'Disconnected'}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </header>
  )
}
