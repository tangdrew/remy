import { defineConfig } from 'drizzle-kit'

// Bun automatically loads .env files, no need for dotenv
// For Node.js, set DATABASE_URL environment variable before running drizzle-kit
const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  throw new Error(
    'DATABASE_URL is not set. Either:\n' +
      '1. Create a .env file in the project root with DATABASE_URL=postgresql://...\n' +
      '2. Or set the DATABASE_URL environment variable directly'
  )
}

export default defineConfig({
  schema: './src/db/drizzle-schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: databaseUrl,
  },
})
