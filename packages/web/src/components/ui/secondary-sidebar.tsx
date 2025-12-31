import React, { createContext, useContext, useState, ReactNode, useEffect } from 'react';
import { useMediaQuery } from '@/hooks/use-media-query';
import { Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useLocation } from '@tanstack/react-router';

interface SecondarySidebarContextType {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  toggle: () => void;
  isMobile: boolean;
}

const SecondarySidebarContext = createContext<SecondarySidebarContextType | undefined>(undefined);

export function SecondarySidebarProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const isMobile = !useMediaQuery("(min-width: 768px)");
  const location = useLocation();

  // Close sidebar on route change for mobile
  useEffect(() => {
    if (isMobile) {
      setIsOpen(false);
    }
  }, [location.pathname, isMobile]);

  const toggle = () => setIsOpen(!isOpen);

  return (
    <SecondarySidebarContext.Provider value={{ isOpen, setIsOpen, toggle, isMobile }}>
      {children}
    </SecondarySidebarContext.Provider>
  );
}

export function useSecondarySidebar() {
  const context = useContext(SecondarySidebarContext);
  // Optional: Return a default if not in provider, or allow it to be undefined?
  // For triggers inside generic components, it might be safer to return null/default if context is missing.
  // But strictly, we should wrap layouts.
  if (!context) {
    // Fallback for when component is used outside of the provider (e.g. desktop specific view not wrapped?)
    // But we plan to wrap the layouts.
    return { isOpen: false, setIsOpen: () => {}, toggle: () => {}, isMobile: false };
  }
  return context;
}

export function SecondarySidebar({ children, className }: { children: ReactNode, className?: string }) {
  const { isOpen, setIsOpen, isMobile } = useSecondarySidebar();

  if (!isMobile) {
    return <aside className={className}>{children}</aside>;
  }

  return (
    <>
      {isOpen && (
        <div 
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm md:hidden"
          onClick={() => setIsOpen(false)}
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 h-full bg-background border-r shadow-lg transition-transform duration-300 ease-in-out md:relative md:translate-x-0 md:shadow-none",
          isOpen ? "translate-x-0" : "-translate-x-full",
          className
        )}
      >
        <div className="md:hidden absolute right-2 top-2 z-50">
            <Button variant="ghost" size="icon" onClick={() => setIsOpen(false)} className="h-8 w-8">
                <X className="w-4 h-4" />
            </Button>
        </div>
        {children}
      </aside>
    </>
  );
}

export function SecondarySidebarTrigger({ className }: { className?: string }) {
    const { toggle, isMobile } = useSecondarySidebar();
    
    if (!isMobile) return null;

    return (
        <Button variant="ghost" size="icon" onClick={toggle} className={cn("-ml-2", className)}>
            <Menu className="w-5 h-5" />
        </Button>
    );
}

