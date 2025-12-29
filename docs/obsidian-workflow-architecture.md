# Obsidian Vault Workflow Architecture

**Status:** Design  
**Date:** 2025-12-28  
**Epic:** remy-qpgahh-mjqi3hse3g3

---

## Executive Summary

This document designs a complete workflow architecture for an overnight cron job that analyzes changes in an Obsidian vault repository and generates a daily digest. The workflow:

1. **Runs daily at 5 AM local time** via Remy's scheduler
2. **Analyzes vault changes** since the last successful run
3. **Extracts and diffs tasks** to identify completed/new items
4. **Generates backlink suggestions** based on content analysis
5. **Injects a digest** into the daily note for that day
6. **Commits and pushes** changes back to the vault repository

**Design Principles Applied:**
- **Deep module**: Simple cron schedule hides complex git+AI workflow
- **Information hiding**: Vault credentials, diff logic, and prompt engineering encapsulated in schedule configuration
- **Define errors out of existence**: Idempotent operations (git pull, commit) handle edge cases gracefully
- **Pull complexity down**: Agent prompt abstracts away git commands into high-level instructions

---

## Table of Contents

1. [System Architecture](#1-system-architecture)
2. [Workflow Steps](#2-workflow-steps)
3. [Agent Prompt Design](#3-agent-prompt-design)
4. [Error Handling & Retry Logic](#4-error-handling--retry-logic)
5. [State Tracking](#5-state-tracking)
6. [Integration with Scheduler](#6-integration-with-scheduler)
7. [Configuration](#7-configuration)
8. [Sequence Diagram](#8-sequence-diagram)
9. [Implementation Checklist](#9-implementation-checklist)
10. [Future Enhancements](#10-future-enhancements)

---

## 1. System Architecture

### High-Level Components

```
┌────────────────────────────────────────────────────────────────┐
│                         Remy Hub                               │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────┐ │
│  │  Scheduler   │  │  Executor    │  │  Agent + Worker      │ │
│  │  (Cron)      │  │              │  │  Tools               │ │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────────────┘ │
│         │                 │                  │                 │
│         │ Trigger at 5AM  │                  │                 │
│         └─────────────────▶                  │                 │
│                           │                  │                 │
│                           │ Execute Schedule │                 │
│                           └──────────────────▶                 │
│                                              │                 │
│                           ┌──────────────────┘                 │
│                           │                                    │
│                           ▼                                    │
│              ┌─────────────────────────────┐                   │
│              │  Obsidian Workflow Agent    │                   │
│              │  (Prompt-Driven)            │                   │
│              └──────────┬──────────────────┘                   │
│                         │                                      │
│         ┌───────────────┼───────────────┬─────────────┐        │
│         ▼               ▼               ▼             ▼        │
│    ┌────────┐    ┌──────────┐    ┌──────────┐  ┌──────────┐  │
│    │  Git   │    │ File I/O │    │  Grep    │  │  Edit    │  │
│    │ Tools  │    │  Tools   │    │  Tools   │  │  Tools   │  │
│    └───┬────┘    └────┬─────┘    └────┬─────┘  └────┬─────┘  │
└────────┼──────────────┼───────────────┼─────────────┼─────────┘
         │              │               │             │
         ▼              ▼               ▼             ▼
┌─────────────────────────────────────────────────────────────────┐
│           Local Filesystem: ~/obsidian-vault-clone              │
│                                                                  │
│  /10 - Daily Notes/                                             │
│    2025-12-28.md    ← Target file for digest injection          │
│    2025-12-27.md                                                │
│                                                                  │
│  /Tasks/                                                         │
│    active.md                                                    │
│    completed.md                                                 │
│                                                                  │
│  /Notes/                                                         │
│    various-notes.md  ← Analyzed for backlink suggestions        │
│                                                                  │
│  .git/                                                           │
└─────────────────────────────────────────────────────────────────┘
         │
         │ Push changes
         ▼
┌─────────────────────────────────────────────────────────────────┐
│           Remote Git Repository                                 │
│           git@github.com:tangdrew/obsidian.git (private)        │
└─────────────────────────────────────────────────────────────────┘
```

### Key Insight: Prompt-Driven Architecture

The workflow is **NOT** a hardcoded script. Instead:
- The **scheduler** triggers a thread with a **detailed prompt**
- The **AI agent** interprets the prompt and uses worker tools to accomplish the task
- This makes the workflow **adaptable** - prompt changes can adjust behavior without code changes

---

## 2. Workflow Steps

The agent executes these steps based on the prompt instructions:

### Step 1: Clone/Pull Latest Vault

**Goal:** Ensure we have the latest vault content from git.

**Tool:** `bash` (worker shell tool)

**Commands:**
```bash
# If first run: clone the vault
if [ ! -d ~/obsidian-vault-clone ]; then
  git clone git@github.com:tangdrew/obsidian.git ~/obsidian-vault-clone
fi

# Pull latest changes
cd ~/obsidian-vault-clone
git pull origin main
```

**Idempotency:** 
- Clone only happens if directory doesn't exist
- Pull is idempotent (safe to run multiple times)

---

### Step 2: Get Diff Since Last Run

**Goal:** Identify what changed since the last successful run.

**State Tracking:** The last successful run timestamp is stored in:
1. **Schedule state** - `lastRunAt` timestamp in database
2. **Vault marker file** - `.remy/last-digest-run` (committed to vault)

**Why both?**
- Database `lastRunAt`: Easy to query from schedule state
- Vault marker: Portable, survives if database is reset

**Tool:** `bash` (git commands)

**Commands:**
```bash
cd ~/obsidian-vault-clone

# Read last run timestamp from vault marker
LAST_RUN=$(cat .remy/last-digest-run 2>/dev/null || echo "7 days ago")

# Get diff of all markdown files changed since last run
git log --since="$LAST_RUN" --name-only --pretty=format: -- "*.md" | sort -u

# Also get unstaged/uncommitted changes
git status --porcelain -- "*.md"
```

**Fallback:** If no marker file exists, default to "7 days ago" to avoid overwhelming first run.

---

### Step 3: Extract and Diff Tasks

**Goal:** Identify completed tasks and new tasks from the diff.

**Task Format in Obsidian:**
- Incomplete: `- [ ] Task description`
- Complete: `- [x] Task description`

**Tools:** `read` (file read), `grep` (pattern search)

**Process:**
1. **Read changed task files** (e.g., `Tasks/active.md`, daily notes)
2. **Search for task patterns:**
   - `grep -E '- \[(x| )\]' file.md`
3. **Compare with previous version** (from git history):
   - Use `git show HEAD~1:path/to/file.md` for previous content
   - Diff the task lists to find:
     - **Completed**: `- [ ]` → `- [x]` (checkbox changed)
     - **New**: `- [ ]` present now, absent before
     - **Deleted**: Present before, absent now

**Example Output:**
```
Completed (3):
- [x] Review pull request for auth refactor
- [x] Update deployment documentation
- [x] Fix bug in schedule executor

New (2):
- [ ] Design Obsidian workflow architecture
- [ ] Implement vault diff analyzer

Removed (1):
- [ ] Old task that was deleted (not completed)
```

---

### Step 4: Analyze Content for Backlink Suggestions

**Goal:** Suggest [[wikilinks]] for unlinked mentions between notes.

**Strategy:**
1. **Build note index** - Extract all note titles from vault
2. **Search for unlinked mentions** - Find note titles mentioned in other notes without `[[]]`
3. **Rank by relevance** - Prioritize based on:
   - Frequency of mention
   - Recency (notes edited in last run)
   - Bidirectional potential (A mentions B, B mentions A)

**Tools:** `read`, `grep`, `glob`

**Process:**
```bash
# 1. Get all note titles (filenames without .md)
find ~/obsidian-vault-clone/Notes -name "*.md" -exec basename {} .md \;

# 2. For each note title, search for unlinked mentions
# Example: Note titled "Project X" mentioned as plain text
grep -r "Project X" ~/obsidian-vault-clone --include="*.md" \
  | grep -v "\[\[Project X\]\]"  # Exclude already linked

# 3. Rank by count and recency
# (This logic is in the prompt - agent decides based on context)
```

**Example Output:**
```
Backlink Suggestions (Top 5):
1. "Project Alpha" mentioned 8 times in 3 notes (not linked)
   - Suggest linking in: Daily Notes/2025-12-27.md, Notes/Q1-Planning.md
2. "Database Migration" mentioned 5 times in 2 notes
   - Suggest linking in: Notes/Technical-Debt.md
...
```

---

### Step 5: Generate Digest Content

**Goal:** Create a structured markdown digest to inject into today's daily note.

**Digest Template:**
```markdown
## 🤖 Daily Digest (Generated {{local_date}})

### ✅ Completed Tasks ({{completed_count}})
{{#each completed_tasks}}
- [x] {{this}}
{{/each}}

### 📝 New Tasks ({{new_count}})
{{#each new_tasks}}
- [ ] {{this}}
{{/each}}

### 🔗 Suggested Backlinks ({{backlink_count}})
{{#each backlinks}}
- "{{this.term}}" mentioned {{this.count}} times
  - Files: {{this.files}}
{{/each}}

### 📊 Vault Stats
- Notes modified: {{modified_count}}
- Lines changed: {{lines_changed}}
- Last scan: {{last_run_date}}

---
*This digest was generated by Remy at {{local_time}}*
```

**Prompt-Driven:** The agent receives this template in the prompt and fills it using:
- Task diff results (from Step 3)
- Backlink analysis (from Step 4)
- Git stats (from Step 2)

**What Drives This?**
The prompt contains:
1. **Instructions** - "Generate a digest following this template..."
2. **Template** - The markdown structure above
3. **Data sources** - "Use task diff results, backlink suggestions, and stats"

The AI agent synthesizes the information and produces the final markdown.

---

### Step 6: Inject Digest into Daily Note

**Goal:** Insert the digest into the correct daily note, creating it if needed.

**Daily Note Path:** `10 - Daily Notes/{{local_date}}.md`
- Example: `10 - Daily Notes/2025-12-28.md`

**Injection Strategy:**

**Option A: Append to End**
- Simple: Just append digest to end of file
- Safe: Never overwrites existing content

**Option B: Insert at Marker** (Recommended)
- Daily note template includes: `<!-- DIGEST_INJECT_HERE -->`
- Replace marker with digest content
- Idempotent: Re-running replaces old digest, doesn't duplicate

**Tools:** `read` (check if file exists), `edit` (insert content) or `write` (create file)

**Process:**
```typescript
// Pseudocode for agent's actions

// 1. Check if daily note exists
const dailyNotePath = `10 - Daily Notes/${local_date}.md`
const noteExists = await fileExists(dailyNotePath)

if (!noteExists) {
  // Create from template
  await write(dailyNotePath, `# ${local_date}\n\n<!-- DIGEST_INJECT_HERE -->\n`)
}

// 2. Read current content
const content = await read(dailyNotePath)

// 3. Replace marker or append
if (content.includes('<!-- DIGEST_INJECT_HERE -->')) {
  const newContent = content.replace(
    '<!-- DIGEST_INJECT_HERE -->',
    digestMarkdown
  )
  await edit(dailyNotePath, content, newContent)
} else {
  // Fallback: append to end
  await edit(dailyNotePath, content, content + '\n\n' + digestMarkdown)
}
```

**Idempotency:**
- Marker-based: Old digest is replaced, not duplicated
- Append: Each run adds a new section (less ideal, but safe)

---

### Step 7: Commit and Push Changes

**Goal:** Save the digest to the vault repository and push to remote.

**Tools:** `bash` (git commands)

**Commands:**
```bash
cd ~/obsidian-vault-clone

# Stage changes
git add "10 - Daily Notes/*.md" .remy/last-digest-run

# Commit with timestamp
git commit -m "Daily digest: $(date +%Y-%m-%d)" \
  -m "Generated by Remy scheduled workflow" \
  -m "- Completed tasks: ${completed_count}" \
  -m "- New tasks: ${new_count}" \
  -m "- Backlink suggestions: ${backlink_count}"

# Push to remote
git push origin main

# Update marker file with current timestamp
echo "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > .remy/last-digest-run
git add .remy/last-digest-run
git commit -m "Update digest run marker"
git push origin main
```

**Idempotency:**
- If no changes: `git commit` exits gracefully (no error)
- If push fails: Retry logic handles transient network errors
- Marker update: Committed separately to track successful completion

**Error Handling:**
- If push fails due to remote changes:
  - Pull with rebase: `git pull --rebase origin main`
  - Retry push
- If merge conflict: Fail run, alert user (rare with daily notes)

---

## 3. Agent Prompt Design

The prompt is the **core of the workflow**. It instructs the AI agent on all steps.

### Prompt Structure

```markdown
# Obsidian Vault Daily Digest

You are an AI assistant that generates daily digests for an Obsidian vault repository.

## Context
- Vault repository: git@github.com:tangdrew/obsidian.git (private)
- Local clone path: ~/obsidian-vault-clone
- Daily notes location: "10 - Daily Notes/YYYY-MM-DD.md"
- Task files: "Tasks/active.md", "Tasks/completed.md"
- Current date (local time): {{local_date}}
- Current time (local time): {{local_time}}
- Timezone: {{timezone}}
- Last successful run: {{last_run_at}} (or "first run" if never executed)

## Your Task

Generate a daily digest for today ({{local_date}}) by following these steps:

### 1. Sync Vault from Git

Clone the vault if not present, or pull latest changes:

```bash
if [ ! -d ~/obsidian-vault-clone ]; then
  git clone git@github.com:tangdrew/obsidian.git ~/obsidian-vault-clone
fi
cd ~/obsidian-vault-clone
git pull origin main
```

If this is the first run (no `~/obsidian-vault-clone` directory), the clone will happen now.

### 2. Determine Changes Since Last Run

Read the last run timestamp from `.remy/last-digest-run`:

```bash
LAST_RUN=$(cat ~/obsidian-vault-clone/.remy/last-digest-run 2>/dev/null || echo "7 days ago")
```

Get list of changed markdown files:

```bash
cd ~/obsidian-vault-clone
git log --since="$LAST_RUN" --name-only --pretty=format: -- "*.md" | sort -u
```

### 3. Extract Task Changes

For each changed file in "Tasks/" or "10 - Daily Notes/":

1. **Read current version** - Use `read` tool
2. **Read previous version** - Use `bash` with `git show HEAD~N:path/to/file.md`
3. **Diff tasks** - Compare lines matching `- [x]` or `- [ ]`
4. **Categorize:**
   - **Completed**: `- [ ]` → `- [x]`
   - **New**: `- [ ]` added
   - **Removed**: Deleted (distinguish from completed)

### 4. Analyze Backlink Opportunities

1. **Get all note titles:**
   ```bash
   find ~/obsidian-vault-clone -name "*.md" -exec basename {} .md \;
   ```

2. **For each note title, search for unlinked mentions:**
   ```bash
   grep -r "Note Title" ~/obsidian-vault-clone --include="*.md" \
     | grep -v "\[\[Note Title\]\]"
   ```

3. **Rank by:**
   - Frequency (how many times mentioned)
   - Recency (mentioned in files changed since last run)

4. **Return top 5 suggestions** with context:
   - Term to link
   - Files where it appears unlinked
   - Count of occurrences

### 5. Generate Digest Markdown

Create a markdown digest using this structure:

```markdown
## 🤖 Daily Digest (Generated {{local_date}})

### ✅ Completed Tasks ({{count}})
{{list of completed tasks}}

### 📝 New Tasks ({{count}})
{{list of new tasks}}

### 🔗 Suggested Backlinks ({{count}})
{{list of backlink suggestions with file locations}}

### 📊 Vault Activity
- Notes modified since last run: {{count}}
- Total lines changed: {{count}}
- Last digest: {{last_run_date}}

---
*Generated by Remy at {{local_time}} ({{timezone}})*
```

### 6. Inject into Daily Note

**File path:** `10 - Daily Notes/{{local_date}}.md`

**Actions:**
1. Check if file exists (use `read` tool)
2. If not, create from template:
   ```markdown
   # {{local_date}}

   <!-- DIGEST_INJECT_HERE -->
   ```
3. Read file content
4. Replace `<!-- DIGEST_INJECT_HERE -->` with digest markdown
5. If marker not found, append digest to end of file
6. Write updated content (use `edit` tool)

### 7. Commit and Push Changes

```bash
cd ~/obsidian-vault-clone

# Update marker file FIRST (so we track this run even if push fails)
echo "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > .remy/last-digest-run
git add .remy/last-digest-run
git commit -m "Start digest run: {{local_date}}"

# Stage daily note
git add "10 - Daily Notes/{{local_date}}.md"

# Commit with detailed message
git commit -m "Daily digest: {{local_date}}" \
  -m "Generated by Remy scheduled workflow" \
  -m "- Completed tasks: {{count}}" \
  -m "- New tasks: {{count}}" \
  -m "- Backlink suggestions: {{count}}"

# Push to remote (with retry on conflict)
git push origin main || (
  git pull --rebase origin main &&
  git push origin main
)
```

**IMPORTANT:** If any step fails, DO NOT update `.remy/last-digest-run`. This ensures the next run will retry the same time range.

## Success Criteria

You have succeeded when:
- ✅ Daily note for {{local_date}} exists and contains the digest
- ✅ Digest includes accurate task diff, backlink suggestions, and stats
- ✅ Changes are committed and pushed to remote repository
- ✅ Marker file `.remy/last-digest-run` is updated with current timestamp

If you encounter errors (git conflicts, file I/O issues, etc.), report them clearly so the retry logic can handle them.

## Tools Available

You have access to:
- `bash` - Run git commands, file operations
- `read` - Read file contents
- `write` - Create new files
- `edit` - Modify existing files
- `glob` - Find files by pattern
- `grep` - Search file contents

## Notes

- Be idempotent: If the digest already exists in today's note, replace it (don't duplicate)
- Handle missing marker file gracefully (first run scenario)
- If vault has uncommitted changes, include them in the diff analysis
- Use `{{local_date}}`, `{{local_time}}`, `{{timezone}}` template variables for timezone-aware formatting

Begin now. First, sync the vault from git.
```

---

### Prompt Template Variables

These are expanded by the scheduler before passing to the agent:

| Variable | Example Value | Description |
|----------|---------------|-------------|
| `{{local_date}}` | `2025-12-28` | Date in schedule's timezone (YYYY-MM-DD) |
| `{{local_time}}` | `05:00:00` | Time in schedule's timezone (HH:MM:SS) |
| `{{timezone}}` | `America/New_York` | IANA timezone name |
| `{{schedule_name}}` | `Obsidian Daily Digest` | Name of the schedule |
| `{{last_run_at}}` | `2025-12-27T05:00:00Z` | Timestamp of last successful run |

---

## 4. Error Handling & Retry Logic

### Error Categories

| Error Type | Retry? | Handling Strategy |
|------------|--------|-------------------|
| **Git clone failure** | ✅ Yes | Network transient - exponential backoff |
| **Git push conflict** | ✅ Yes | Pull rebase automatically, retry push |
| **API rate limit** (AI) | ✅ Yes | Backoff, retry after delay |
| **File not found** | ❌ No | Report to user, may need vault structure fix |
| **Invalid cron expression** | ❌ No | Permanent error, requires schedule edit |
| **Merge conflict** | ❌ No | Rare, requires manual intervention |

### Retry Configuration

From existing scheduler design:

```typescript
interface RetryConfig {
  retryEnabled: boolean           // true for this workflow
  maxRetries: number              // 3 attempts total
  retryDelayMs: number            // 60000 (1 minute)
  retryBackoffMultiplier: number  // 2.0 (exponential)
}
```

**Retry Schedule:**
- Attempt 1: Run at 5:00 AM (scheduled time)
- Attempt 2: Run at 5:01 AM (1 minute delay)
- Attempt 3: Run at 5:03 AM (2 minute delay)
- Attempt 4: Run at 5:07 AM (4 minute delay)

After 4 failed attempts, schedule is marked as failed and user is notified.

### Idempotency Guarantees

All operations are designed to be safe to retry:

1. **Git clone** - Skipped if directory exists
2. **Git pull** - Idempotent (no-op if up to date)
3. **Digest injection** - Marker-based replacement (not append)
4. **Git commit** - No error if no changes
5. **Git push** - Auto-rebases on conflict

**Key:** The marker file `.remy/last-digest-run` is only updated AFTER successful push. This ensures retries process the same time range.

---

## 5. State Tracking

### Database State (Schedule Record)

From `schedules` table:

```typescript
{
  id: "schedule-123",
  name: "Obsidian Daily Digest",
  type: "recurring",
  cron: "0 5 * * *",              // 5 AM daily
  timezone: "America/New_York",   // Local timezone
  enabled: true,
  
  lastRunAt: "2025-12-27T10:00:00Z",  // Last successful run (UTC)
  nextRunAt: "2025-12-28T10:00:00Z",  // Next scheduled run (UTC, = 5AM EST)
  
  retryEnabled: true,
  maxRetries: 3,
  retryDelayMs: 60000,
  retryBackoffMultiplier: 2.0
}
```

### Vault State (Marker File)

**File:** `~/obsidian-vault-clone/.remy/last-digest-run`

**Content:**
```
2025-12-27T10:00:00Z
```

**Purpose:**
- Portable state that travels with the vault
- Survives database resets
- Used as fallback if database `lastRunAt` is missing

**Update Strategy:**
1. Write marker BEFORE pushing changes
2. Commit and push marker along with digest
3. This ensures the marker reflects the actual committed state

### Run History (schedule_runs Table)

Each execution creates a record:

```typescript
{
  id: "run-456",
  scheduleId: "schedule-123",
  threadId: "thread-789",         // Link to conversation thread
  
  startedAt: "2025-12-28T10:00:00Z",
  completedAt: "2025-12-28T10:02:15Z",
  durationMs: 135000,             // 2 minutes 15 seconds
  
  status: "completed",            // or "failed", "running"
  
  attemptNumber: 1,               // First attempt succeeded
  triggeredBy: "cron",            // vs "manual" or "retry"
  
  errorType: null,
  errorMessage: null
}
```

**Benefits:**
- Audit trail of all executions
- Performance tracking (duration)
- Debugging failures (error messages, stack traces)
- Retry chain tracking (retryOfRunId)

---

## 6. Integration with Scheduler

### Scheduler Configuration

The schedule is created via Remy's web UI or API:

```typescript
const schedule = {
  name: "Obsidian Daily Digest",
  type: "recurring",
  cron: "0 5 * * *",                    // 5 AM
  timezone: "America/New_York",
  enabled: true,
  
  prompt: `<full prompt from Section 3>`,
  
  threadTitleTemplate: "Daily Digest: {{local_date}}",
  
  allowedTools: [
    "worker-main__bash",         // Shell commands for git
    "worker-main__read",         // Read files
    "worker-main__write",        // Create files
    "worker-main__edit",         // Edit files
    "worker-main__glob",         // Find files
    "worker-main__grep"          // Search content
  ],
  
  retryEnabled: true,
  maxRetries: 3,
  retryDelayMs: 60000,            // 1 minute
  retryBackoffMultiplier: 2.0
}
```

### How It Works

From existing `ScheduleExecutor` implementation:

```typescript
// 1. Scheduler ticks every 60 seconds
scheduler.tick()

// 2. Query for due schedules
const dueSchedules = db.schedules.where({
  enabled: true,
  nextRunAt: { lte: new Date() }
})

// 3. For each due schedule, execute
for (const schedule of dueSchedules) {
  await scheduleExecutor.executeSchedule(schedule)
}

// 4. Executor creates thread and runs agent
async executeSchedule(schedule) {
  // Create run record
  const run = await createScheduleRun({ ... })
  
  // Create thread
  const thread = await createThread({
    title: expandTemplate(schedule.threadTitleTemplate, schedule),
    sourceType: 'schedule',
    sourceId: schedule.id
  })
  
  // Expand prompt template
  const prompt = expandTemplate(schedule.prompt, schedule)
  
  // Create initial message
  await createMessage({
    threadId: thread.id,
    role: 'user',
    content: prompt
  })
  
  // Filter and auto-approve tools
  const tools = filterTools(schedule.allowedTools)
  
  // Run agent conversation
  await runAgentConversation(
    agentConfig,
    [{ role: 'user', content: prompt }],
    { threadId: thread.id, clientId: `schedule:${schedule.id}` },
    streamManager,
    tools  // All tools pre-approved for scheduled execution
  )
  
  // Mark run complete
  await updateScheduleRun(run.id, { status: 'completed' })
  
  // Update schedule nextRunAt
  const nextRunAt = getNextRunTime(schedule.cron, new Date(), schedule.timezone)
  await updateSchedule(schedule.id, { nextRunAt, lastRunAt: new Date() })
}
```

**Key Points:**
- Tools are **pre-approved** (no user present to approve)
- Prompt is **expanded** with template variables before execution
- Thread is linked to schedule via `sourceType='schedule'`, `sourceId=schedule.id`
- Failures trigger retry logic automatically

---

## 7. Configuration

### Required Setup

**1. Git SSH Access**

The Remy hub server needs SSH access to the private vault repository:

```bash
# On hub server, generate SSH key if not present
ssh-keygen -t ed25519 -C "remy-hub@your-domain.com"

# Add public key to GitHub
cat ~/.ssh/id_ed25519.pub
# → Add to GitHub: Settings → SSH Keys
```

**Test:**
```bash
ssh -T git@github.com
# Should output: "Hi tangdrew! You've successfully authenticated..."
```

**2. Vault Directory Permissions**

```bash
# Create .remy directory in vault for marker files
mkdir -p ~/obsidian-vault-clone/.remy

# Add .remy/last-digest-run to .gitignore if you don't want it committed
# (Recommended: DO commit it so state is portable)
```

**3. Daily Note Template**

Update your Obsidian daily note template to include the injection marker:

```markdown
# {{date}}

## Morning Reflection
<!-- Your manual content here -->

## Tasks
- [ ] Review daily digest
- [ ] Plan priorities

<!-- DIGEST_INJECT_HERE -->

## Evening Review
<!-- Your manual content here -->
```

**4. Schedule Creation**

Via Remy web UI:
1. Navigate to `/schedules`
2. Click "New Schedule"
3. Fill in:
   - **Name:** Obsidian Daily Digest
   - **Type:** Recurring (Cron)
   - **Cron:** `0 5 * * *`
   - **Timezone:** America/New_York (or your local timezone)
   - **Prompt:** Paste full prompt from Section 3
   - **Thread Title Template:** `Daily Digest: {{local_date}}`
   - **Allowed Tools:** Select bash, read, write, edit, glob, grep
   - **Retry Enabled:** Yes
   - **Max Retries:** 3
4. Save and enable

---

## 8. Sequence Diagram

```mermaid
sequenceDiagram
    participant S as Scheduler
    participant E as ScheduleExecutor
    participant A as Agent
    participant W as Worker Tools
    participant G as Git (Vault)
    participant DB as Database

    Note over S: Every 60s, check for due schedules
    S->>DB: Query schedules WHERE nextRunAt <= now
    DB-->>S: [Obsidian Daily Digest schedule]
    
    S->>E: executeSchedule(schedule)
    E->>DB: createScheduleRun(status='running')
    DB-->>E: run{id, scheduleId, startedAt}
    
    E->>DB: createThread(sourceType='schedule')
    DB-->>E: thread{id, title}
    
    E->>DB: updateScheduleRun(threadId)
    
    E->>E: expandTemplate(prompt, schedule)
    Note over E: Variables replaced:<br/>{{local_date}} → 2025-12-28<br/>{{timezone}} → America/New_York
    
    E->>DB: createMessage(role='user', content=expandedPrompt)
    
    E->>A: runAgentConversation(thread, prompt, tools)
    
    Note over A: Agent interprets prompt:<br/>"First, sync vault from git..."
    
    A->>W: bash("git clone ... || git pull ...")
    W->>G: git pull origin main
    G-->>W: Already up to date.
    W-->>A: Success
    
    A->>W: bash("cat .remy/last-digest-run")
    W-->>A: "2025-12-27T10:00:00Z"
    
    A->>W: bash("git log --since='2025-12-27T10:00:00Z' ...")
    W-->>A: [list of changed .md files]
    
    A->>W: read("Tasks/active.md")
    W-->>A: [current task list]
    
    A->>W: bash("git show HEAD~1:Tasks/active.md")
    W-->>A: [previous task list]
    
    Note over A: Diff tasks:<br/>- Completed: 3<br/>- New: 2
    
    A->>W: glob("**/*.md")
    W-->>A: [all note files]
    
    A->>W: grep("unlinked term", "Notes/*.md")
    W-->>A: [mentions without [[links]]]
    
    Note over A: Generate digest markdown
    
    A->>W: read("10 - Daily Notes/2025-12-28.md")
    W-->>A: [note content with marker]
    
    A->>W: edit(file, old, new) [replace marker with digest]
    W-->>A: Success
    
    A->>W: bash("echo '2025-12-28T10:02:00Z' > .remy/last-digest-run")
    W-->>A: Success
    
    A->>W: bash("git add ... && git commit -m 'Daily digest' && git push")
    W->>G: git push origin main
    G-->>W: Success
    W-->>A: Success
    
    A-->>E: Conversation complete
    
    E->>DB: updateScheduleRun(status='completed', durationMs=135000)
    
    E->>E: getNextRunTime(cron, timezone)
    Note over E: Next run: 2025-12-29 05:00 EST<br/>(2025-12-29T10:00:00Z)
    
    E->>DB: updateSchedule(nextRunAt, lastRunAt)
    
    E-->>S: Execution complete
    
    Note over S: Sleep 60s, repeat
```

### ASCII Sequence Diagram (Alternative)

```
┌───────────┐  ┌──────────┐  ┌────────┐  ┌────────┐  ┌──────┐
│ Scheduler │  │ Executor │  │  Agent │  │ Worker │  │  Git │
└─────┬─────┘  └────┬─────┘  └────┬───┘  └───┬────┘  └───┬──┘
      │             │              │          │           │
      │ Tick (5AM)  │              │          │           │
      │────────────▶│              │          │           │
      │             │              │          │           │
      │             │ Create run   │          │           │
      │             │──────────────▶          │           │
      │             │              │          │           │
      │             │ Create thread│          │           │
      │             │──────────────▶          │           │
      │             │              │          │           │
      │             │ Run agent    │          │           │
      │             │──────────────▶          │           │
      │             │              │          │           │
      │             │              │ git pull │           │
      │             │              │─────────▶───────────▶
      │             │              │          │◀──────────┤
      │             │              │          │           │
      │             │              │ Get diff │           │
      │             │              │─────────▶───────────▶
      │             │              │          │◀──────────┤
      │             │              │          │           │
      │             │              │ Read files          │
      │             │              │─────────▶           │
      │             │              │◀─────────           │
      │             │              │          │           │
      │             │              │ Generate digest     │
      │             │              │──────────           │
      │             │              │          │           │
      │             │              │ Edit note│           │
      │             │              │─────────▶           │
      │             │              │◀─────────           │
      │             │              │          │           │
      │             │              │ git push │           │
      │             │              │─────────▶───────────▶
      │             │              │          │◀──────────┤
      │             │              │          │           │
      │             │◀─────────────┤          │           │
      │             │              │          │           │
      │             │ Update run   │          │           │
      │             │──────────────▶          │           │
      │             │              │          │           │
      │◀────────────┤              │          │           │
      │             │              │          │           │
```

---

## 9. Implementation Checklist

### Phase 1: Basic Workflow (MVP)

- [ ] **Write agent prompt** (Section 3)
  - Include all 7 steps
  - Add template variables
  - Test prompt manually with agent

- [ ] **Create schedule in Remy**
  - Set cron: `0 5 * * *`
  - Set timezone: `America/New_York`
  - Paste full prompt
  - Configure allowed tools

- [ ] **Set up git access**
  - Generate SSH key on hub server
  - Add public key to GitHub
  - Test `git clone` manually

- [ ] **Test execution manually**
  - Trigger schedule via "Run Now" button (if available)
  - Verify thread is created
  - Check agent conversation in UI
  - Confirm digest injected into daily note
  - Verify git commit and push

- [ ] **Verify retry logic**
  - Simulate failure (e.g., invalid git URL)
  - Confirm retry attempts occur
  - Check `schedule_runs` table for retry chain

### Phase 2: Refinements

- [ ] **Improve task diffing**
  - Handle edge cases (e.g., checkboxes in code blocks)
  - Add support for subtasks (`  - [ ]`)
  - Ignore task metadata (e.g., dates, tags)

- [ ] **Enhance backlink analysis**
  - Score by TF-IDF (term frequency–inverse document frequency)
  - Exclude common words ("the", "and", etc.)
  - Limit to notes changed in last run (performance)

- [ ] **Add vault statistics**
  - Word count changes
  - Note count (total, added, deleted)
  - Most active folders

- [ ] **Customize digest template**
  - Allow user to edit template in schedule config
  - Support conditional sections (e.g., hide if no backlinks)
  - Add emoji/formatting options

### Phase 3: Advanced Features

- [ ] **Weekly/monthly digests**
  - Summary of week's tasks
  - Top backlink suggestions
  - Vault growth metrics

- [ ] **Smart backlink insertion**
  - Not just suggest, but auto-insert `[[links]]`
  - Require user approval (add to digest for review)

- [ ] **Integration with other tools**
  - Export tasks to external task manager
  - Send digest via email or Slack

- [ ] **Performance optimization**
  - Cache note index (don't rebuild every run)
  - Incremental diff (only analyze changed files)
  - Parallel file processing

---

## 10. Future Enhancements

### 1. Multi-Vault Support

Support multiple Obsidian vaults:

```typescript
const schedules = [
  {
    name: "Personal Vault Digest",
    vault: "git@github.com:tangdrew/obsidian-personal.git",
    cron: "0 5 * * *"
  },
  {
    name: "Work Vault Digest",
    vault: "git@github.com:acme-corp/obsidian-work.git",
    cron: "0 8 * * 1-5"  // Weekdays only
  }
]
```

Each schedule gets its own clone directory and marker file.

---

### 2. Custom Digest Plugins

Allow user-defined digest sections via plugins:

```typescript
interface DigestPlugin {
  name: string
  async generate(vault: VaultContext): Promise<string>
}

// Example: Habit tracker plugin
const habitTracker: DigestPlugin = {
  name: "Habit Tracker",
  async generate(vault) {
    const habits = await vault.read("Habits/tracker.md")
    // Parse habit checkboxes, return markdown summary
    return "## 🎯 Habit Streak: 7 days"
  }
}
```

Plugins are executed in sequence, and their outputs are concatenated into the digest.

---

### 3. Interactive Digest Editing

After digest is generated but before commit:

1. Post digest to thread as assistant message
2. Ask user: "Review digest? Reply 'approve' to commit, or suggest edits"
3. If user edits, regenerate digest
4. On approval, commit and push

This adds a human-in-the-loop step for quality control.

---

### 4. Semantic Search for Backlinks

Instead of exact text matching, use embeddings for semantic similarity:

```typescript
// For each note, generate embedding
const noteEmbedding = await generateEmbedding(noteContent)

// Find semantically similar notes
const suggestions = vault.notes
  .map(note => ({
    note,
    similarity: cosineSimilarity(noteEmbedding, note.embedding)
  }))
  .filter(s => s.similarity > 0.7)
  .sort((a, b) => b.similarity - a.similarity)
```

This finds related notes even if they don't share exact keywords.

---

### 5. Conflict Resolution Strategies

For merge conflicts during push:

**Strategy 1: Ours (Scheduled)**
- Prefer the digest version
- Discard remote changes to daily note

**Strategy 2: Theirs (Manual)**
- Prefer manual edits
- Append digest below manual content

**Strategy 3: Merge (Smart)**
- Parse markdown sections
- Merge non-conflicting sections
- Alert user for manual review of conflicts

---

### 6. Digest Delivery Options

Beyond injecting into daily note:

- **Email digest** - Send via email to user
- **Slack/Discord post** - Post to channel
- **Markdown file in vault** - Separate `Digests/2025-12-28.md`
- **Push notification** - Mobile app notification

These can be configured per schedule.

---

### 7. Natural Language Schedule Config

Instead of YAML/JSON, use natural language:

> "Every weekday at 8 AM, analyze my work vault and send me a digest of completed tasks and new notes via email."

Remy's agent parses this and creates the schedule configuration automatically.

---

## Summary

This architecture provides a **robust, scalable, and maintainable** solution for automated Obsidian vault digests:

### Key Strengths

1. **Prompt-driven** - Workflow logic lives in the prompt, not code. Easy to iterate and customize.
2. **Idempotent** - All operations are safe to retry. Failures don't corrupt state.
3. **Observable** - Full execution history tracked in `schedule_runs` table. Easy to debug.
4. **Extensible** - Template variables, plugin system, and custom tools allow deep customization.
5. **Integrated** - Leverages existing Remy scheduler, agent, and worker infrastructure. No new services needed.

### Deep Module Design

- **Interface:** Simple cron schedule + prompt
- **Implementation:** Complex git operations, diff analysis, AI synthesis, and state management
- **Ratio:** 10 lines of config → 200+ lines of workflow logic → Deep ✓

### What's Hidden (Information Hiding)

- Git SSH authentication
- Diff algorithm details
- Template variable expansion
- Retry backoff calculation
- Tool filtering and auto-approval
- State synchronization (DB + vault marker)

**User sees:** "Schedule runs at 5 AM, generates digest, commits to vault"

**System does:** 7-step workflow with error handling, retries, and state tracking

---

## Next Steps for Implementation

1. **Write the prompt** - Start with Section 3 template, refine for your vault structure
2. **Test manually** - Run prompt in a thread, verify tools work correctly
3. **Create schedule** - Use Remy web UI to configure cron + prompt
4. **Monitor first run** - Check execution history, review thread conversation
5. **Iterate** - Adjust prompt based on results, add sections to digest

**Estimated effort:** 2-4 hours to implement MVP, 1-2 days for refinements

---

## Appendix: Example Digest Output

```markdown
## 🤖 Daily Digest (Generated 2025-12-28)

### ✅ Completed Tasks (3)
- [x] Review pull request for auth refactor
- [x] Update deployment documentation
- [x] Fix bug in schedule executor retry logic

### 📝 New Tasks (2)
- [ ] Design Obsidian workflow architecture
- [ ] Implement vault diff analyzer

### 🔗 Suggested Backlinks (5)

1. **"Project Alpha"** - mentioned 8 times (not linked)
   - Files: `Daily Notes/2025-12-27.md`, `Notes/Q1-Planning.md`, `Notes/Budget.md`

2. **"Database Migration"** - mentioned 5 times (not linked)
   - Files: `Notes/Technical-Debt.md`, `Daily Notes/2025-12-20.md`

3. **"Team Retrospective"** - mentioned 3 times (not linked)
   - Files: `Daily Notes/2025-12-27.md`, `Meetings/2025-12-27.md`

4. **"API Design"** - mentioned 2 times (not linked)
   - Files: `Notes/Architecture.md`, `Daily Notes/2025-12-26.md`

5. **"User Feedback"** - mentioned 2 times (not linked)
   - Files: `Notes/Product-Roadmap.md`, `Daily Notes/2025-12-25.md`

### 📊 Vault Activity
- Notes modified since last run: 12
- Total lines changed: +284 / -156
- Last digest: 2025-12-27 05:00 EST

---
*Generated by Remy at 05:00:15 (America/New_York)*
```

---

**End of Architecture Document**
