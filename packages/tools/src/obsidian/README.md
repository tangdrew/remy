# Obsidian Plugin

MCP tool plugin for Obsidian vault automation.

## Status

**Scaffold Complete** - All types and tool definitions are in place. Implementation cells will add the actual functionality.

## Files

- **types.ts** - All TypeScript interfaces from design docs
- **config.ts** - Configuration validation and path security
- **index.ts** - Main plugin class with tool routing

## Tools

1. `get-vault-diff` - Track vault changes since last run
2. `extract-tasks` - Parse task items from markdown files
3. `diff-tasks` - Compare task snapshots
4. `suggest-backlinks` - Analyze content for wikilink suggestions
5. `inject-digest` - Write content to daily note sections
6. `get-daily-note` - Read daily note with auto-creation

All tools currently throw "Not implemented" - waiting for implementation cells.

## Design

Based on:
- `docs/obsidian-tools-spec.md` - Full tool specifications
- `docs/obsidian-task-schema.md` - Task extraction schema
- `packages/tools/src/fs/index.ts` - FsPlugin pattern

## Testing

```bash
# Verify scaffold
bun run packages/tools/src/obsidian/index.ts

# Build check
cd packages/tools
bun build src/obsidian/index.ts --format esm --outdir dist
```

## Next Steps

Implementation cells will add:
1. Vault diff detection (git + mtime fallback)
2. Task parser (markdown checkbox + Dataview metadata)
3. Task diff detector (snapshot comparison)
4. Backlink suggestion engine (TF-IDF or embeddings)
5. Daily note injection (section handling)
6. Daily note reader (template support)
