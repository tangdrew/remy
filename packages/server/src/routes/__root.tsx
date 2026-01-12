import { createRootRoute, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { AppLayout } from '@/components/layout/AppLayout'
import { RemyZeroProvider } from '@/components/providers/zero-provider'

// Import CSS with ?url for proper handling in head()
import appCss from '../styles/globals.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Remy v2' },
    ],
    links: [{ rel: 'stylesheet', href: appCss }],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
})

/**
 * Shell component - renders the HTML document structure
 * This runs during SSR and must include Scripts for client hydration
 */
function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body className="bg-background text-foreground antialiased">
        {children}
        <Scripts />
      </body>
    </html>
  )
}

/**
 * Root component - wraps all routes with AppLayout
 * RemyZeroProvider handles SSR gracefully by waiting until mounted
 */
function RootComponent() {
  return (
    <RemyZeroProvider>
      <AppLayout>
        <Outlet />
      </AppLayout>
    </RemyZeroProvider>
  )
}
