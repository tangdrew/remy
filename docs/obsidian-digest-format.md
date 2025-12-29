# Obsidian Daily Digest Format & Injection Design

**Status:** Design  
**Date:** 2025-12-28  
**Related Epic:** remy-qpgahh-mjqi3hse3g3 (Obsidian Overnight Digest)

---

## Executive Summary

This document defines the format and injection mechanism for AI-generated daily digests in Obsidian vaults. The digest is a **concise, scannable summary** prepended to daily notes, designed for quick review at the start of each day.

### Design Principles

Following the **deep modules** principle from system design:

- **Simple interface:** Just two markers (`%%BEGIN DIGEST%%` / `%%END DIGEST%%`) define the digest boundary
- **Deep implementation:** Complex logic (analysis, link suggestion, task extraction) hidden behind clean output
- **Define errors away:** Idempotent injection—running twice produces same result
- **Pull complexity down:** Injection handles edge cases (frontmatter, existing digest, missing file) internally

---

## 1. Digest Format

### 1.1 Structure

```markdown
%%BEGIN DIGEST%%
<!-- Auto-generated on YYYY-MM-DD at HH:MM:SS -->

## 📊 Vault Summary
[Brief 1-2 sentence overview of changes]

## 🔗 Suggested Links
- [[Note A]] ↔ [[Note B]]: [Why these relate]
- [[Note C]] → [[Existing Tag]]: [Reasoning]

## ✅ Task Changes
- [ ] New task from [[Note D]]
- [x] Completed task in [[Note E]]

## 💡 Ideas to Explore
- [Insight or pattern noticed]
- [Connection worth investigating]

%%END DIGEST%%
```

### 1.2 Section Details

| Section | Purpose | Content |
|---------|---------|---------|
| **Vault Summary** | High-level overview | 1-2 sentences: "Created 3 notes, updated 5. Main themes: project planning, health tracking." |
| **Suggested Links** | Backlink opportunities | Max 5 suggestions with rationale. Format: `[[Source]] ↔ [[Target]]: Why` |
| **Task Changes** | Task delta | New/completed tasks only (not all tasks). Empty if none. |
| **Ideas to Explore** | Emergent insights | 2-3 patterns or connections noticed. Open-ended prompts. |

### 1.3 Design Rationale

**Why Obsidian comments (`%%...%%`)?**
- Invisible in reading mode—doesn't clutter the note
- Prevents digest from being indexed in search
- Clear signal to exclude from future analysis

**Why fixed sections?**
- Scannable—user knows where to look
- Parser-friendly—easy to extract specific sections later
- Consistent—same structure every day

**Why emoji icons?**
- Visual anchors for quick scanning
- Personality without verbosity
- Obsidian renders them natively

**Why short?**
- Users review this daily—respect their time
- Forces prioritization (only important changes)
- Low friction = higher engagement

---

## 2. Marker Syntax

### 2.1 Markers

```
%%BEGIN DIGEST%%
...
%%END DIGEST%%
```

**Properties:**
- Obsidian comments (invisible in reading view)
- Exact string match for reliable parsing
- No parameters (simplicity over flexibility)

### 2.2 Exclusion from Analysis

When analyzing vault changes, **skip content between markers:**

```typescript
function stripDigests(content: string): string {
  const digestRegex = /%%BEGIN DIGEST%%[\s\S]*?%%END DIGEST%%\n*/g
  return content.replace(digestRegex, '')
}
```

**Why exclude?**
- Prevents feedback loop (digest content influencing next digest)
- Focuses analysis on user-created content
- Reduces token usage (don't re-analyze AI output)

---

## 3. Injection Logic

### 3.1 Target Location

**Path:** `10 - Daily Notes/YYYY-MM-DD.md`

**Date format:** ISO 8601 date (e.g., `2025-12-28.md`)

**Timezone:** Schedule's configured timezone (default: UTC)

### 3.2 Injection Algorithm (Pseudocode)

```typescript
async function injectDigest(
  vaultPath: string,
  date: Date,
  digestContent: string
): Promise<void> {
  const notePath = `${vaultPath}/10 - Daily Notes/${formatDate(date)}.md`
  
  // 1. Read existing note (or create empty)
  let content = await readFileOrEmpty(notePath)
  
  // 2. Extract frontmatter (if exists)
  const { frontmatter, body } = parseFrontmatter(content)
  
  // 3. Remove existing digest (if any)
  const bodyWithoutDigest = stripDigests(body)
  
  // 4. Construct new content
  const newContent = [
    frontmatter ? `---\n${frontmatter}\n---` : '',
    digestContent,
    bodyWithoutDigest.trimStart()
  ].filter(Boolean).join('\n\n')
  
  // 5. Write atomically
  await writeFile(notePath, newContent)
}
```

### 3.3 Edge Cases Handled

| Case | Behavior |
|------|----------|
| **File doesn't exist** | Create new file with digest only |
| **File has frontmatter** | Preserve frontmatter, insert digest after it |
| **Existing digest present** | Replace old digest (idempotent) |
| **File is empty** | Insert digest at top |
| **No frontmatter** | Insert digest at very top |
| **Multiple digests** | Remove all, insert one (defensive) |

### 3.4 Frontmatter Preservation

Obsidian daily notes often have frontmatter like:

```yaml
---
created: 2025-12-28
tags: [daily-note]
---
```

**Injection order:**
1. Frontmatter (if exists)
2. Blank line
3. Digest
4. Blank line
5. User content

**Example output:**

```markdown
---
created: 2025-12-28
tags: [daily-note]
---

%%BEGIN DIGEST%%
<!-- Auto-generated on 2025-12-28 at 06:00:15 -->
...
%%END DIGEST%%

# Today's Plan
- Review project roadmap
```

---

## 4. Rendering in Obsidian

### 4.1 Reading Mode

Digest is **invisible** due to `%%...%%` comments. User sees:

```markdown
# Today's Plan
- Review project roadmap
```

### 4.2 Editing Mode

Digest is **visible** with gray background (Obsidian's comment styling). User can:
- Manually delete digest markers to "accept" content
- Edit digest (but will be overwritten next run)
- Collapse digest section if editor supports folding

### 4.3 Live Preview

Digest is **hidden** (same as reading mode).

---

## 5. Implementation Details

### 5.1 Digest Generation (Agent Prompt)

The scheduled agent receives a prompt like:

```
Analyze vault changes in the last 24 hours and generate a daily digest.

Use this exact format:

%%BEGIN DIGEST%%
<!-- Auto-generated on {{datetime}} -->

## 📊 Vault Summary
[1-2 sentence overview]

## 🔗 Suggested Links
[Max 5 suggestions with rationale]

## ✅ Task Changes
[New/completed tasks only]

## 💡 Ideas to Explore
[2-3 insights or patterns]

%%END DIGEST%%

Guidelines:
- Keep it SHORT—user reviews this every morning
- Focus on actionable insights (links to add, tasks to act on)
- Skip sections if empty (e.g., no task changes)
- Be specific (link to note names, not vague references)

Now analyze these changed files: [...]
```

### 5.2 Tool Sequence

The agent will likely use these tools:

1. **fs.search** - Find files modified in last 24h
2. **fs.read** - Read changed files
3. **fs.read** - Read daily note (to check for frontmatter)
4. **fs.write** - Inject digest into daily note

### 5.3 Schedule Configuration

Example schedule in web UI:

```json
{
  "name": "Obsidian Overnight Digest",
  "type": "recurring",
  "cron": "0 6 * * *",
  "timezone": "America/New_York",
  "prompt": "[Digest generation prompt from 5.1]",
  "threadTitleTemplate": "Digest for {{date}}",
  "allowedTools": [
    "fs.search",
    "fs.read", 
    "fs.write"
  ]
}
```

---

## 6. Example Digest (Full)

```markdown
%%BEGIN DIGEST%%
<!-- Auto-generated on 2025-12-28 at 06:00:15 -->

## 📊 Vault Summary
Created 2 notes, updated 4. Main themes: project planning (Remy features), health tracking (workout log).

## 🔗 Suggested Links
- [[Scheduled Workflows Design]] ↔ [[Obsidian Digest]]: Both part of Remy scheduled features
- [[Morning Routine]] → [[Health Tracking]]: References workout but not linked
- [[Project Ideas]] ↔ [[Backlog]]: Three ideas from yesterday moved to backlog

## ✅ Task Changes
- [ ] Implement digest injection logic (from [[Obsidian Digest]])
- [ ] Review timezone support PR (from [[Scheduled Workflows Design]])
- [x] Complete workout log template (in [[Health Tracking]])

## 💡 Ideas to Explore
- You're creating many interconnected features in Remy—consider a system architecture diagram
- Health tracking notes cluster around morning routine—could be a dedicated folder?

%%END DIGEST%%
```

**Token count:** ~250 tokens (well within limits for daily generation)

---

## 7. Alternative Designs Considered

### 7.1 Append vs. Prepend

| Approach | Pros | Cons | Decision |
|----------|------|------|----------|
| **Prepend** | First thing user sees | May push content down | ✅ **Chosen** |
| **Append** | Doesn't disrupt existing content | User might miss it | ❌ |

**Rationale:** Digest is for **morning review**—user should see it immediately.

### 7.2 Separate Digest File vs. Injection

| Approach | Pros | Cons | Decision |
|----------|------|------|----------|
| **Separate file** | Cleaner separation | Extra file to open | ❌ |
| **Inject into daily note** | Single source of truth | Mixes AI/user content | ✅ **Chosen** |

**Rationale:** Users already open daily note every morning—reduce friction.

### 7.3 Visible Sections vs. Hidden

| Approach | Pros | Cons | Decision |
|----------|------|------|----------|
| **Visible (normal markdown)** | Can reference/quote digest | Clutters reading mode | ❌ |
| **Hidden (`%%...%%`)** | Clean reading experience | Can't easily copy snippets | ✅ **Chosen** |

**Rationale:** Digest is **actionable metadata**, not permanent content. User should act on it (add links, complete tasks), then it's disposable.

### 7.4 Marker Syntax Options

| Syntax | Pros | Cons | Decision |
|--------|------|------|----------|
| `%%BEGIN DIGEST%%` | Obsidian native, invisible | Longer | ✅ **Chosen** |
| `<!-- DIGEST:START -->` | Portable (HTML comment) | Visible in reading mode | ❌ |
| `#digest` (tag) | Searchable | Doesn't define boundaries | ❌ |
| Custom frontmatter key | Structured | Can't exclude from analysis | ❌ |

**Rationale:** Obsidian comments are the **only** way to have invisible, boundary-defined blocks.

---

## 8. Future Enhancements (Out of Scope)

### 8.1 Interactive Digest

- Buttons: "Add This Link" → Appends backlink to note
- Checkboxes: "Accept Suggestion" → Adds to user content
- **Complexity:** Requires plugin or DataviewJS

### 8.2 Digest History

- Store digests in separate folder for later reference
- Graph view of suggested links over time
- **Complexity:** Extra files, more storage

### 8.3 Customizable Sections

- User defines which sections to include
- Template variables for section content
- **Complexity:** Configuration explosion, harder to maintain

### 8.4 Digest Themes

- Different formats for weekdays vs. weekends
- Project-specific digests (e.g., only work notes)
- **Complexity:** Multiple templates, conditional logic

**Decision:** Start simple. Add features based on user feedback.

---

## 9. Testing Strategy

### 9.1 Unit Tests (Injection Logic)

```typescript
describe('injectDigest', () => {
  test('creates new file if missing', async () => {
    const digest = '%%BEGIN DIGEST%%\nTest\n%%END DIGEST%%'
    await injectDigest('/vault', new Date(), digest)
    expect(fs.read('/vault/10 - Daily Notes/2025-12-28.md'))
      .toBe(digest)
  })
  
  test('preserves frontmatter', async () => {
    const existing = '---\ntags: [daily]\n---\n\n# Content'
    const digest = '%%BEGIN DIGEST%%\nTest\n%%END DIGEST%%'
    await fs.write('/vault/...', existing)
    await injectDigest('/vault', new Date(), digest)
    
    expect(fs.read('/vault/...')).toContain('tags: [daily]')
    expect(fs.read('/vault/...')).toContain('%%BEGIN DIGEST%%')
    expect(fs.read('/vault/...')).toContain('# Content')
  })
  
  test('replaces existing digest (idempotent)', async () => {
    const old = '%%BEGIN DIGEST%%\nOld\n%%END DIGEST%%\n\n# Content'
    const newDigest = '%%BEGIN DIGEST%%\nNew\n%%END DIGEST%%'
    await fs.write('/vault/...', old)
    await injectDigest('/vault', new Date(), newDigest)
    
    const result = fs.read('/vault/...')
    expect(result).toContain('New')
    expect(result).not.toContain('Old')
    expect(result.match(/%%BEGIN DIGEST%%/g).length).toBe(1)
  })
})
```

### 9.2 Integration Test (Full Schedule)

```typescript
test('overnight digest schedule', async () => {
  // 1. Create test vault with changed files
  await createTestVault({
    'Notes/Project A.md': '# New project idea',
    'Notes/Project B.md': '# Related to [[Project A]]'
  })
  
  // 2. Create schedule
  const schedule = await createSchedule({
    cron: '0 6 * * *',
    prompt: '[digest prompt]',
    allowedTools: ['fs.search', 'fs.read', 'fs.write']
  })
  
  // 3. Trigger manually
  await executeSchedule(schedule.id)
  
  // 4. Verify digest created
  const dailyNote = await fs.read('/vault/10 - Daily Notes/2025-12-28.md')
  expect(dailyNote).toContain('%%BEGIN DIGEST%%')
  expect(dailyNote).toContain('Project A')
})
```

---

## 10. Appendix: Complete Example

### Before Injection

**File:** `10 - Daily Notes/2025-12-28.md`

```markdown
---
created: 2025-12-28
tags: [daily-note]
weather: sunny
---

# Today's Goals
- Finish digest design
- Review PR feedback

## Notes
- Had great idea about linking system
```

### After Injection

**File:** `10 - Daily Notes/2025-12-28.md`

```markdown
---
created: 2025-12-28
tags: [daily-note]
weather: sunny
---

%%BEGIN DIGEST%%
<!-- Auto-generated on 2025-12-28 at 06:00:15 -->

## 📊 Vault Summary
Created 1 note, updated 3. Main theme: Remy digest feature design.

## 🔗 Suggested Links
- [[Obsidian Digest]] ↔ [[Scheduled Workflows Design]]: Both part of scheduled features
- [[Daily Notes]] → [[PKM System]]: References note-taking workflow

## ✅ Task Changes
- [ ] Implement digest injection (from [[Obsidian Digest]])
- [x] Complete design doc (from [[Yesterday's Note]])

## 💡 Ideas to Explore
- Consider adding digest history for later reference
- Link suggestion algorithm could use graph centrality

%%END DIGEST%%

# Today's Goals
- Finish digest design
- Review PR feedback

## Notes
- Had great idea about linking system
```

### In Reading Mode (Obsidian)

User sees:

```markdown
# Today's Goals
- Finish digest design
- Review PR feedback

## Notes
- Had great idea about linking system
```

Digest is completely hidden—clean reading experience.

---

## 11. Implementation Checklist

When implementing this design:

- [ ] Create `injectDigest()` function with frontmatter support
- [ ] Create `stripDigests()` helper for analysis exclusion
- [ ] Test edge cases (no file, no frontmatter, multiple digests)
- [ ] Update scheduled agent prompt with exact format template
- [ ] Configure schedule with file system tools (`fs.search`, `fs.read`, `fs.write`)
- [ ] Add timezone support to schedule (for correct date calculation)
- [ ] Test full flow: schedule trigger → analysis → injection → verification
- [ ] Document for users: how to disable, customize, or remove digest

---

## References

- [Obsidian Comment Syntax](https://help.obsidian.md/Editing+and+formatting/Basic+formatting+syntax#Comments)
- [Scheduled Workflows Design](./scheduled-workflows-design.md)
- [System Design Principles](../AGENTS.md)
- [Remy Spec](../spec.md)
