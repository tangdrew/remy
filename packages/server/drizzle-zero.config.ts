import { defineConfig } from 'drizzle-zero'

export default defineConfig({
  schema: './src/db/drizzle-schema.ts',
  out: './src/db/zero-schema.generated.ts',
})
