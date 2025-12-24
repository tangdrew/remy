import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import viteTsConfigPaths from 'vite-tsconfig-paths'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'
// import { livestoreDevtoolsPlugin } from '@livestore/devtools-vite'

const config = defineConfig({
  plugins: [
    devtools(),
    nitro(),
    // this is the plugin that enables path aliases
    viteTsConfigPaths({
      projects: ['./tsconfig.json'],
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    // LiveStore devtools - disabled due to SSR compatibility issues with TanStack Start
    // livestoreDevtoolsPlugin({ schemaPath: './src/store/schema.ts' }),
  ],
  // Required for LiveStore workers
  worker: { format: 'es' },
  // Required for @livestore/wa-sqlite - see https://github.com/vitejs/vite/issues/8427
  // Also exclude @livestore/livestore to prevent Vite from incorrectly bundling namespace exports
  // effect is excluded because the sync backend uses it
  optimizeDeps: {
    exclude: [
      '@livestore/wa-sqlite',
      '@livestore/livestore',
      '@livestore/adapter-web',
      '@livestore/react',
      '@remy/livestore-sync-durable',
      'effect',
      // Native Node.js modules that can't be bundled by esbuild
      'fsevents',
      'lightningcss',
    ],
  },
})

export default config
