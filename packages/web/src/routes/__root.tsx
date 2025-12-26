import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRoute,
  useRouterState,
} from "@tanstack/react-router";
import { Header } from "../components/layout/Header";
import { Sidebar } from "../components/layout/Sidebar";
import { StoreProvider } from "../store";

// Import CSS with ?url for proper handling in head()
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Remy" },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootDocument,
  component: RootLayout,
});

/**
 * Shell component - renders the HTML document structure
 * This runs during SSR, so it must NOT use any browser APIs or LiveStore
 */
function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <HeadContent />
      </head>
      <body className="bg-background text-foreground">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

/**
 * Root layout component - renders the app chrome
 * This runs client-side with LiveStore context
 *
 * Special routes like /clear-storage bypass the StoreProvider
 * to allow clearing OPFS without worker locks.
 */
function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  // Routes that should bypass LiveStore (no worker initialization)
  const bypassStoreRoutes = ["/clear-storage"];
  const shouldBypassStore = bypassStoreRoutes.some((route) =>
    pathname.startsWith(route),
  );

  // Render without StoreProvider for special utility routes
  if (shouldBypassStore) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <Outlet />
      </div>
    );
  }

  return (
    <StoreProvider>
      <div className="flex h-screen">
        <Sidebar />
        <div className="flex-1 flex flex-col">
          <Header />
          <main className="flex-1 overflow-auto">
            <Outlet />
          </main>
        </div>
      </div>
    </StoreProvider>
  );
}
