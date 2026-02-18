/**
 * One-time OAuth2 setup for Google Calendar plugin.
 *
 * Prerequisites:
 *   1. Create a Google Cloud project and enable the Calendar API
 *   2. Create OAuth2 credentials (Desktop application type)
 *   3. Set consent screen to "In Production" (avoids 7-day token expiry)
 *   4. Set GOOGLE_CALENDAR_CLIENT_ID and GOOGLE_CALENDAR_CLIENT_SECRET in .env
 *
 * Usage:
 *   bun scripts/google-calendar-auth.ts
 *
 * This will open your browser to authenticate with Google, then print the
 * refresh token to add to your .env file.
 */

const CLIENT_ID = process.env.GOOGLE_CALENDAR_CLIENT_ID
const CLIENT_SECRET = process.env.GOOGLE_CALENDAR_CLIENT_SECRET

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Missing required environment variables:')
  if (!CLIENT_ID) console.error('  - GOOGLE_CALENDAR_CLIENT_ID')
  if (!CLIENT_SECRET) console.error('  - GOOGLE_CALENDAR_CLIENT_SECRET')
  console.error('\nSet these in your .env file and try again.')
  process.exit(1)
}

const SCOPES = 'https://www.googleapis.com/auth/calendar.readonly'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const TIMEOUT_MS = 2 * 60 * 1000 // 2 minutes

let server: ReturnType<typeof Bun.serve> | null = null

// Auto-shutdown after timeout
const timeout = setTimeout(() => {
  console.error('\nTimeout: no OAuth callback received within 2 minutes.')
  server?.stop()
  process.exit(1)
}, TIMEOUT_MS)

server = Bun.serve({
  port: 0, // Random available port
  async fetch(req) {
    const url = new URL(req.url)

    if (url.pathname !== '/callback') {
      return new Response('Not found', { status: 404 })
    }

    const code = url.searchParams.get('code')
    const error = url.searchParams.get('error')

    if (error) {
      console.error(`\nOAuth error: ${error}`)
      clearTimeout(timeout)
      setTimeout(() => {
        server?.stop()
        process.exit(1)
      }, 100)
      return new Response(
        '<html><body><h1>Authorization Failed</h1><p>You can close this tab.</p></body></html>',
        { headers: { 'Content-Type': 'text/html' } }
      )
    }

    if (!code) {
      return new Response('Missing authorization code', { status: 400 })
    }

    // Exchange code for tokens
    try {
      const redirectUri = `http://127.0.0.1:${server!.port}/callback`
      const body = new URLSearchParams({
        code,
        client_id: CLIENT_ID!,
        client_secret: CLIENT_SECRET!,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      })

      const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      })

      if (!res.ok) {
        const text = await res.text()
        console.error(`\nToken exchange failed (${res.status}): ${text}`)
        clearTimeout(timeout)
        setTimeout(() => {
          server?.stop()
          process.exit(1)
        }, 100)
        return new Response(
          '<html><body><h1>Token Exchange Failed</h1><p>Check terminal for details.</p></body></html>',
          { headers: { 'Content-Type': 'text/html' } }
        )
      }

      const data = (await res.json()) as { refresh_token?: string; access_token: string }

      if (!data.refresh_token) {
        console.error('\nNo refresh token received. Make sure you:')
        console.error('  1. Used access_type=offline in the auth URL')
        console.error('  2. Used prompt=consent in the auth URL')
        console.error('  3. Have not already authorized this app (revoke access and retry)')
        clearTimeout(timeout)
        setTimeout(() => {
          server?.stop()
          process.exit(1)
        }, 100)
        return new Response(
          '<html><body><h1>No Refresh Token</h1><p>Check terminal for details.</p></body></html>',
          { headers: { 'Content-Type': 'text/html' } }
        )
      }

      console.log('\nSuccess! Add this to your .env file:\n')
      console.log(`GOOGLE_CALENDAR_REFRESH_TOKEN=${data.refresh_token}`)
      console.log()

      clearTimeout(timeout)
      setTimeout(() => {
        server?.stop()
        process.exit(0)
      }, 100)

      return new Response(
        '<html><body><h1>Authorization Complete</h1><p>Refresh token has been printed to your terminal. You can close this tab.</p></body></html>',
        { headers: { 'Content-Type': 'text/html' } }
      )
    } catch (err) {
      console.error('\nToken exchange error:', err)
      clearTimeout(timeout)
      setTimeout(() => {
        server?.stop()
        process.exit(1)
      }, 100)
      return new Response(
        '<html><body><h1>Error</h1><p>Check terminal for details.</p></body></html>',
        { headers: { 'Content-Type': 'text/html' } }
      )
    }
  },
})

const redirectUri = `http://127.0.0.1:${server.port}/callback`
const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
authUrl.searchParams.set('client_id', CLIENT_ID)
authUrl.searchParams.set('redirect_uri', redirectUri)
authUrl.searchParams.set('response_type', 'code')
authUrl.searchParams.set('scope', SCOPES)
authUrl.searchParams.set('access_type', 'offline')
authUrl.searchParams.set('prompt', 'consent')

console.log('Google Calendar OAuth2 Setup')
console.log('============================')
console.log(`\nCallback server listening on http://127.0.0.1:${server.port}`)
console.log('\nOpening browser for authorization...\n')

// Open browser
const openCommand =
  process.platform === 'darwin'
    ? ['open', authUrl.toString()]
    : process.platform === 'win32'
      ? ['cmd', '/c', 'start', authUrl.toString()]
      : ['xdg-open', authUrl.toString()]

Bun.spawn(openCommand, { stdout: 'ignore', stderr: 'ignore' })

console.log('If the browser did not open, visit this URL manually:')
console.log(authUrl.toString())
console.log('\nWaiting for authorization (2 minute timeout)...')
