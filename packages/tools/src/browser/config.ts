/**
 * Browser plugin configuration
 */

export interface BrowserConfig {
  /** Playwriter relay host */
  host: string
  /** Playwriter relay port */
  port: number
  /** Auth token for remote relay */
  token?: string
  /** Default operation timeout (ms) */
  timeout: number
}

const DEFAULTS: BrowserConfig = {
  host: 'localhost',
  port: 19988,
  timeout: 30_000,
}

/**
 * Parse and merge browser config from raw input and environment variables.
 * Environment variables take lowest priority (defaults > env > explicit config).
 */
export function parseBrowserConfig(raw?: unknown): BrowserConfig {
  const env = {
    host: process.env.PLAYWRITER_HOST,
    port: process.env.PLAYWRITER_PORT ? Number(process.env.PLAYWRITER_PORT) : undefined,
    token: process.env.PLAYWRITER_TOKEN,
    timeout: process.env.PLAYWRITER_TIMEOUT ? Number(process.env.PLAYWRITER_TIMEOUT) : undefined,
  }

  const explicit = (raw && typeof raw === 'object' ? raw : {}) as Partial<BrowserConfig>

  return {
    host: explicit.host ?? env.host ?? DEFAULTS.host,
    port: explicit.port ?? env.port ?? DEFAULTS.port,
    token: explicit.token ?? env.token ?? DEFAULTS.token,
    timeout: explicit.timeout ?? env.timeout ?? DEFAULTS.timeout,
  }
}
