/**
 * Auth Command - Manage Anthropic OAuth authentication
 *
 * Commands:
 * - auth login: Interactive OAuth login flow
 * - auth list: Show stored credentials
 * - auth logout: Remove stored credentials
 */

import { Command } from 'commander'
import {
  generatePKCE,
  buildAuthorizationURL,
  exchangeCode,
  OAUTH_CONFIG,
} from '@remy/hub/auth/oauth'
import { FileTokenStore } from '@remy/hub/auth/storage'

/**
 * Format milliseconds until expiry as human-readable string
 */
function formatExpiry(expiresAtMs: number): string {
  const now = Date.now()
  const diffMs = expiresAtMs - now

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
 * Login with Claude Max OAuth
 */
async function login(): Promise<void> {
  console.log('\n🔐 Anthropic OAuth Login\n')

  // Generate PKCE
  const pkce = await generatePKCE()
  console.log('Generated PKCE challenge')

  // Build auth URL for Claude Max
  const authUrl = buildAuthorizationURL({
    mode: 'max',
    pkceChallenge: pkce.challenge,
    state: pkce.verifier,
  })

  console.log('\n📋 Steps to authenticate:\n')
  console.log('1. Open this URL in your browser:')
  console.log(`\n   ${authUrl}\n`)
  console.log('2. Log in with your Claude Max account')
  console.log('3. Authorize the application')
  console.log('4. Copy the authorization code from the redirect URL')
  console.log('   (The code appears after "code=" in the URL)\n')

  // Try to open browser on macOS
  try {
    const proc = Bun.spawn(['open', authUrl], {
      stdout: 'ignore',
      stderr: 'ignore',
    })
    await proc.exited
    console.log('✓ Opened browser automatically\n')
  } catch {
    // Browser open failed, user will need to copy URL manually
  }

  // Prompt for code
  process.stdout.write('Enter authorization code: ')

  const reader = Bun.stdin.stream().getReader()
  const decoder = new TextDecoder()
  let code = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break

    const chunk = decoder.decode(value)
    code += chunk

    if (code.includes('\n')) {
      code = code.trim()
      break
    }
  }

  reader.releaseLock()

  if (!code) {
    console.error('\n❌ No authorization code provided')
    process.exit(1)
  }

  // Exchange code for tokens
  console.log('\nExchanging code for tokens...')

  try {
    const tokens = await exchangeCode({
      code,
      verifier: pkce.verifier,
    })

    // Store tokens
    const store = new FileTokenStore()
    await store.setTokens(tokens)

    console.log('\n✅ Login successful!')
    console.log(`   Token expires in: ${formatExpiry(tokens.expiresAtMs)}`)
    console.log('   Tokens stored in: ~/.config/remy/auth.json\n')
  } catch (error) {
    console.error('\n❌ Login failed:', error instanceof Error ? error.message : error)
    process.exit(1)
  }
}

/**
 * List stored credentials
 */
async function list(): Promise<void> {
  const store = new FileTokenStore()
  const tokens = await store.getTokens()

  console.log('\n📋 Stored Credentials\n')

  if (!tokens) {
    console.log('   No credentials stored')
    console.log('   Run `remy auth login` to authenticate\n')
    return
  }

  const isExpired = tokens.expiresAtMs <= Date.now()
  const status = isExpired ? '❌ expired' : '✓ valid'

  console.log('   Provider:  Anthropic (Claude Max)')
  console.log('   Type:      OAuth')
  console.log(`   Status:    ${status}`)
  console.log(`   Expires:   ${formatExpiry(tokens.expiresAtMs)}`)
  console.log('   Location:  ~/.config/remy/auth.json\n')
}

/**
 * Logout and remove stored credentials
 */
async function logout(): Promise<void> {
  const store = new FileTokenStore()
  const tokens = await store.getTokens()

  if (!tokens) {
    console.log('\n📋 No credentials stored\n')
    return
  }

  await store.clearTokens()
  console.log('\n✅ Logged out successfully')
  console.log('   Removed credentials from ~/.config/remy/auth.json\n')
}

/**
 * Auth command with subcommands
 */
export const authCommand = new Command('auth').description('Manage Anthropic OAuth authentication')

authCommand.command('login').description('Login with Claude Max OAuth').action(login)

authCommand.command('list').description('Show stored credentials').action(list)

authCommand.command('logout').description('Remove stored credentials').action(logout)
