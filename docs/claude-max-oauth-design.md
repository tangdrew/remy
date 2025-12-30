# Claude Max OAuth Implementation Design

## Overview

This document describes how to implement Claude Max subscription support in Remy, allowing users to authenticate with their Anthropic Claude Pro/Max subscription instead of requiring an API key.

## Background

### How OpenCode Does It

OpenCode implements Claude Max support through:

1. **Plugin architecture** (`opencode-anthropic-auth`) that handles OAuth flows
2. **PKCE-based OAuth** with Anthropic's OAuth endpoints
3. **Custom fetch wrapper** that injects Bearer tokens instead of API keys
4. **Persistent token storage** in `~/.config/opencode/auth.json`

### Key OAuth Parameters (from OpenCode)

```javascript
// OAuth Configuration
const CLIENT_ID = "9d1c250a-e61b-44d9-88ed-5944d1962f5e"  // OpenCode's registered app

// For Claude Max users
const AUTH_URL = "https://claude.ai/oauth/authorize"

// For Console/API key users  
const CONSOLE_AUTH_URL = "https://console.anthropic.com/oauth/authorize"

// Token endpoint (same for both)
const TOKEN_URL = "https://console.anthropic.com/v1/oauth/token"

// Redirect URI
const REDIRECT_URI = "https://console.anthropic.com/oauth/code/callback"

// Required scopes
const SCOPES = "org:create_api_key user:profile user:inference"

// Required beta header for OAuth
const BETA_HEADER = "oauth-2025-04-20,claude-code-20250219,interleaved-thinking-2025-05-14,fine-grained-tool-streaming-2025-05-14"
```

### OAuth Flow

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Remy CLI  │     │  claude.ai  │     │  Anthropic  │
│   or Web    │     │   OAuth     │     │   Token     │
└──────┬──────┘     └──────┬──────┘     └──────┬──────┘
       │                   │                   │
       │ 1. Generate PKCE  │                   │
       │    (verifier +    │                   │
       │     challenge)    │                   │
       │                   │                   │
       │ 2. Open browser ──┼──────────────────▶│
       │    with auth URL  │                   │
       │                   │                   │
       │                   │ 3. User logs in   │
       │                   │    & approves     │
       │                   │                   │
       │◀──────────────────┼── 4. Redirect     │
       │    with code      │    with code      │
       │                   │                   │
       │ 5. Exchange code ─┼──────────────────▶│
       │    + verifier     │                   │
       │                   │                   │
       │◀──────────────────┼── 6. Return       │
       │                   │    tokens         │
       │                   │                   │
       │ 7. Store tokens   │                   │
       │    locally        │                   │
       └───────────────────┴───────────────────┘
```

## Current State in Remy

### Existing Infrastructure

We already have foundational pieces:

```
packages/hub/src/providers/
├── anthropic-oauth.ts       # OAuth provider wrapper (custom fetch)
├── anthropic-oauth.test.ts  # Tests for OAuth provider
├── token-store.ts           # Token storage/refresh logic
└── token-store.test.ts      # Tests for token store
```

**`anthropic-oauth.ts`** - Creates an Anthropic provider with OAuth support:
- Wraps fetch to inject Bearer tokens
- Handles token refresh on 401/403
- Removes x-api-key header

**`token-store.ts`** - Token management:
- `TokenStore` interface for persistence
- `createTokenProvider()` - Creates provider from store
- Automatic refresh with 5-minute buffer
- Single-flight refresh (prevents race conditions)

### What's Missing

1. **OAuth Flow Initiation** - PKCE generation, auth URL construction
2. **Token Exchange** - Code-to-token exchange with Anthropic
3. **Persistent Storage** - File-based or DB-based token storage
4. **CLI Authentication** - `remy auth login` command
5. **Web Authentication** - OAuth callback routes in web UI
6. **Hub Integration** - Wire OAuth provider into agent system

## Implementation Plan

### Phase 1: Core OAuth Module

Create a new module for OAuth flow handling:

```
packages/hub/src/auth/
├── oauth.ts           # OAuth flow (PKCE, auth URL, exchange)
├── oauth.test.ts      # Tests
├── storage.ts         # File-based token storage
├── storage.test.ts    # Tests
└── index.ts           # Public exports
```

**`oauth.ts`** responsibilities:
```typescript
// Generate PKCE challenge/verifier pair
export function generatePKCE(): Promise<{ verifier: string; challenge: string }>

// Build authorization URL for Claude Max
export function buildAuthorizationURL(options: {
  mode: 'max' | 'console'
  pkceChallenge: string
  state: string
}): string

// Exchange authorization code for tokens
export function exchangeCode(options: {
  code: string
  verifier: string
}): Promise<OAuthTokens | { type: 'failed' }>

// Refresh expired tokens
export function refreshTokens(refreshToken: string): Promise<OAuthTokens>
```

**`storage.ts`** responsibilities:
```typescript
// File-based storage (like OpenCode)
export class FileTokenStore implements TokenStore {
  constructor(filePath?: string)  // Default: ~/.config/remy/auth.json
  
  getTokens(): Promise<StoredTokens | null>
  setTokens(tokens: StoredTokens): Promise<void>
  clearTokens(): Promise<void>
}

// Or DB-based for multi-user scenarios
export class DbTokenStore implements TokenStore {
  constructor(db: Database, userId: string)
  // ... same interface
}
```

### Phase 2: CLI Authentication

Add authentication commands to CLI:

```
packages/cli/src/commands/
└── auth.ts            # Auth subcommands
```

**Commands:**
```bash
# Login with Claude Max subscription
remy auth login
# > Select provider: [Anthropic Claude Max] / [API Key]
# > Opening browser for authentication...
# > Paste authorization code: ____
# > Login successful!

# List stored credentials
remy auth list
# > anthropic: oauth (expires in 23h)

# Logout
remy auth logout
# > Select provider to remove: [anthropic]
# > Removed credential for anthropic
```

### Phase 3: Web UI Authentication (Optional)

If web UI authentication is needed:

```
packages/web/src/routes/
├── auth/
│   ├── login.tsx      # Login page with provider selection
│   └── callback.tsx   # OAuth callback handler
```

**Flow:**
1. User clicks "Login with Claude Max"
2. Redirected to Anthropic OAuth
3. Anthropic redirects back to `/auth/callback?code=...`
4. Callback exchanges code, stores tokens, redirects to app

### Phase 4: Hub Integration

Wire OAuth into the agent system:

```typescript
// packages/hub/src/agent/model-factory.ts

export function createModel(config: ModelConfig) {
  if (config.auth?.type === 'oauth') {
    const store = new FileTokenStore()
    const tokenProvider = createTokenProvider(store, ANTHROPIC_CLIENT_ID)
    
    return createAnthropicWithOAuth({
      auth: {
        mode: 'oauth',
        tokenProvider,
        betaHeader: ANTHROPIC_BETA_HEADER,
      },
    })
  }
  
  // Fallback to API key
  return createAnthropic({ apiKey: config.apiKey })
}
```

## Security Considerations

### Token Storage
- File permissions: `0600` (owner read/write only)
- Tokens never logged or exposed in error messages
- Refresh tokens are long-lived; protect them

### PKCE
- Use cryptographically secure random verifier (43+ chars)
- SHA-256 for challenge generation
- Verifier stored only in memory during flow

### Client ID
- OpenCode's client ID is public (embedded in published npm package)
- We could use the same ID or register our own app with Anthropic
- Using our own ID would require Anthropic approval

## Open Questions

1. **Client ID**: Should we use OpenCode's public client ID or register our own?
   - Pros of reusing: Works immediately, Anthropic has approved the scopes
   - Cons: Tied to OpenCode's registration, may have usage limits

2. **Storage Location**: File vs DB?
   - File: Simple, works offline, familiar (like OpenCode)
   - DB: Better for multi-user, server-side scenarios

3. **Web UI Auth**: Is this needed initially?
   - CLI-only is simpler to implement
   - Web UI can be added later

## Cost Tracking

For Claude Max users, API calls don't have per-token costs. The implementation should:
- Set model costs to 0 when using OAuth
- Skip cost calculations in usage tracking
- Optionally show "Max subscription" instead of cost estimates

## Testing Strategy

1. **Unit Tests**: Mock OAuth endpoints, test PKCE generation, token refresh
2. **Integration Tests**: Test against real Anthropic endpoints (with test account)
3. **E2E Tests**: Full CLI auth flow with mock browser

## References

- [OpenCode Anthropic Auth Plugin](https://github.com/sst/opencode-anthropic-auth)
- [OpenCode Provider Implementation](https://github.com/sst/opencode/blob/main/packages/opencode/src/provider/provider.ts)
- [Anthropic OAuth Documentation](https://docs.anthropic.com/en/docs/oauth) (if available)
- [PKCE RFC 7636](https://tools.ietf.org/html/rfc7636)
