/**
 * File-based token storage for OAuth tokens
 *
 * Stores OAuth tokens in a JSON file in the user's config directory.
 */

import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises'

/**
 * Stored token data
 */
export interface StoredTokens {
  accessToken: string
  refreshToken: string
  expiresAtMs: number
}

/**
 * Token store interface
 */
export interface TokenStore {
  getTokens(): Promise<StoredTokens | null>
  setTokens(tokens: StoredTokens): Promise<void>
  clearTokens(): Promise<void>
}

/**
 * Default path for storing auth tokens
 */
const DEFAULT_AUTH_PATH = join(homedir(), '.config', 'remy', 'auth.json')

/**
 * File-based implementation of TokenStore
 *
 * Stores tokens in a JSON file, creating the directory structure if needed.
 */
export class FileTokenStore implements TokenStore {
  private readonly filePath: string

  constructor(filePath?: string) {
    this.filePath = filePath ?? DEFAULT_AUTH_PATH
  }

  async getTokens(): Promise<StoredTokens | null> {
    try {
      const content = await readFile(this.filePath, 'utf-8')
      const data = JSON.parse(content) as StoredTokens

      // Validate required fields
      if (!data.accessToken || !data.refreshToken || typeof data.expiresAtMs !== 'number') {
        return null
      }

      return data
    } catch (error) {
      // File doesn't exist or is invalid
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null
      }
      console.error('[storage] Failed to read tokens:', error)
      return null
    }
  }

  async setTokens(tokens: StoredTokens): Promise<void> {
    // Ensure directory exists
    const dir = this.filePath.substring(0, this.filePath.lastIndexOf('/'))
    await mkdir(dir, { recursive: true })

    await writeFile(this.filePath, JSON.stringify(tokens, null, 2), 'utf-8')
  }

  async clearTokens(): Promise<void> {
    try {
      await unlink(this.filePath)
    } catch (error) {
      // Ignore if file doesn't exist
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error
      }
    }
  }
}
