/**
 * Auth Command - Manage AI provider authentication via Pi SDK
 *
 * Uses Pi's AuthStorage which handles OAuth flows, token persistence,
 * and auto-refresh. Credentials are stored in ~/.pi/agent/auth.json
 * and shared with the Remy app server automatically.
 *
 * Commands:
 * - auth login: Interactive OAuth login flow
 * - auth list: Show stored credentials
 * - auth logout: Remove stored credentials
 */

import { Command } from 'commander'
import { AuthStorage } from '@mariozechner/pi-coding-agent'
import type { OAuthLoginCallbacks } from '@mariozechner/pi-ai'

const authStorage = new AuthStorage()

/**
 * Format milliseconds until expiry as human-readable string
 */
function formatExpiry(expiresMs: number): string {
  const now = Date.now()
  const diffMs = expiresMs - now

  if (diffMs <= 0) {
    return 'expired'
  }

  const hours = Math.floor(diffMs / (1000 * 60 * 60))
  const days = Math.floor(hours / 24)

  if (days > 0) {
    return `${days}d ${hours % 24}h`
  }
  if (hours > 0) {
    return `${hours}h`
  }

  const minutes = Math.floor(diffMs / (1000 * 60))
  return `${minutes}m`
}

/**
 * Read a line from stdin
 */
async function readLine(): Promise<string> {
  const reader = Bun.stdin.stream().getReader()
  const decoder = new TextDecoder()
  let input = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break

    const chunk = decoder.decode(value)
    input += chunk

    if (input.includes('\n')) {
      input = input.trim()
      break
    }
  }

  reader.releaseLock()
  return input
}

/**
 * Login with an OAuth provider
 */
async function login(providerArg?: string): Promise<void> {
  const providers = authStorage.getOAuthProviders()

  if (providers.length === 0) {
    console.error('No OAuth providers available')
    process.exit(1)
  }

  let providerId: string

  if (providerArg) {
    // Use the provider specified as argument
    const match = providers.find(p => p.id === providerArg)
    if (!match) {
      console.error(`Unknown OAuth provider: ${providerArg}`)
      console.error(`Available: ${providers.map(p => p.id).join(', ')}`)
      process.exit(1)
    }
    providerId = match.id
  } else {
    // Default to anthropic
    providerId = 'anthropic'
  }

  const provider = providers.find(p => p.id === providerId)!
  console.log(`\nLogging in with ${provider.name}...\n`)

  const callbacks: OAuthLoginCallbacks = {
    onAuth: (info) => {
      console.log('Open this URL in your browser:\n')
      console.log(`  ${info.url}\n`)
      if (info.instructions) {
        console.log(info.instructions)
        console.log()
      }

      // Try to open browser on macOS
      try {
        Bun.spawn(['open', info.url], {
          stdout: 'ignore',
          stderr: 'ignore',
        })
      } catch {
        // Browser open failed, user will copy URL manually
      }
    },

    onPrompt: async (prompt) => {
      process.stdout.write(`${prompt.message} `)
      const answer = await readLine()
      if (!answer && !prompt.allowEmpty) {
        throw new Error('No input provided')
      }
      return answer
    },

    onProgress: (message) => {
      console.log(message)
    },
  }

  try {
    await authStorage.login(providerId, callbacks)
    console.log('\nLogin successful!')
    console.log('Credentials stored in: ~/.pi/agent/auth.json\n')
  } catch (error) {
    console.error('\nLogin failed:', error instanceof Error ? error.message : error)
    process.exit(1)
  }
}

/**
 * List stored credentials
 */
function list(): void {
  const providers = authStorage.list()

  console.log('\nStored Credentials\n')

  if (providers.length === 0) {
    console.log('  No credentials stored')
    console.log('  Run `remy auth login` to authenticate\n')
    return
  }

  for (const providerId of providers) {
    const cred = authStorage.get(providerId)
    if (!cred) continue

    if (cred.type === 'oauth') {
      const isExpired = cred.expires <= Date.now()
      const status = isExpired ? 'expired' : 'valid'
      console.log(`  ${providerId}: oauth (${status}, expires in ${formatExpiry(cred.expires)})`)
    } else {
      const maskedKey = cred.key.length > 8
        ? `${cred.key.slice(0, 4)}...${cred.key.slice(-4)}`
        : '****'
      console.log(`  ${providerId}: api_key (${maskedKey})`)
    }
  }

  console.log(`\n  Location: ~/.pi/agent/auth.json\n`)
}

/**
 * Logout from a provider
 */
function logout(providerArg?: string): void {
  const providerId = providerArg || 'anthropic'

  if (!authStorage.has(providerId)) {
    console.log(`\nNo credentials stored for ${providerId}\n`)
    return
  }

  authStorage.logout(providerId)
  console.log(`\nLogged out from ${providerId}`)
  console.log('Removed credentials from ~/.pi/agent/auth.json\n')
}

/**
 * Auth command with subcommands
 */
export const authCommand = new Command('auth').description('Manage AI provider authentication')

authCommand
  .command('login')
  .description('Login with an OAuth provider (default: anthropic)')
  .argument('[provider]', 'OAuth provider ID (e.g. anthropic, github-copilot)')
  .action(login)

authCommand
  .command('list')
  .description('Show stored credentials')
  .action(list)

authCommand
  .command('logout')
  .description('Remove stored credentials')
  .argument('[provider]', 'Provider to logout from (default: anthropic)')
  .action(logout)
