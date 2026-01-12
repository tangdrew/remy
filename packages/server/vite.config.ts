import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import viteTsConfigPaths from 'vite-tsconfig-paths'
import type { Plugin, ViteDevServer } from 'vite'

/**
 * Vite plugin to add API route middleware
 * This handles /api/* routes before TanStack Start
 */
function apiRoutesPlugin(): Plugin {
  return {
    name: 'api-routes',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url?.startsWith('/api/')) {
          try {
            // Dynamically import the API router
            const { handleApiRequest } = await server.ssrLoadModule('./src/lib/api/router.ts')
            const handled = await handleApiRequest(req, res)
            if (handled) return
          } catch (error) {
            console.error('[api-routes] Error:', error)
          }
        }
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [
    viteTsConfigPaths({
      projects: ['./tsconfig.json'],
    }),
    tailwindcss(),
    apiRoutesPlugin(),
    tanstackStart(),
    viteReact(),
  ],
  server: {
    port: 3000,
    // Allow requests from Docker containers (zero-cache uses host.docker.internal)
    allowedHosts: ['localhost', 'host.docker.internal'],
  },
})
