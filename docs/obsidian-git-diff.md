# Git Diff Analysis for Obsidian Vaults

**Purpose:** Research document for analyzing Obsidian vault changes via git  
**Context:** Overnight cron job to generate daily digests from vault changes  
**Vault:** `tangdrew/obsidian` (private git repo)  
**Target:** Daily Notes in `10 - Daily Notes/YYYY-MM-DD.md`  

---

## Table of Contents

1. [Overview](#overview)
2. [Getting Changes from Last 24 Hours](#getting-changes-from-last-24-hours)
3. [Parsing Diff Output](#parsing-diff-output)
4. [Filtering Strategies](#filtering-strategies)
5. [Handling Edge Cases](#handling-edge-cases)
6. [Performance Optimization](#performance-optimization)
7. [Implementation Recommendations](#implementation-recommendations)

---

## Overview

### Goals

- Identify all vault changes in the last 24 hours
- Parse changes to extract: new files, deleted files, modified files, line-level changes
- Filter out noise: digests, config files, whitespace-only changes
- Handle multiple commits per day and merge commits
- Optimize for large vaults (1000+ files)

### Assumptions

- Vault is synced via **both** iCloud AND git
- `obsidian-git` plugin likely auto-commits (multiple commits per day expected)
- Previous digests should be excluded from analysis
- `.obsidian/` config folder should be ignored

---

## Getting Changes from Last 24 Hours

### 1. List Commits in Time Range

```bash
# Basic: List commits from last 24 hours
git log --since="24 hours ago" --pretty=format:"%H|%an|%ae|%ad|%s" --date=iso

# Output format: commit_hash|author|email|date|subject
# Example:
# b0d0c56|Andrew Tang|andrew@example.com|2025-12-28 19:04:59 -0600|feat: update daily note
```

**Options:**
- `--since="24 hours ago"` - Time range filter
- `--since="2025-12-28 00:00:00"` - Absolute timestamp (useful for overnight runs)
- `--no-merges` - Exclude merge commits (recommended)
- `--all` - Include all branches (usually not needed for main vault)
- `--pretty=format:"%H|%s"` - Custom output format

### 2. Get File-Level Changes

```bash
# Option A: Name and status only (fast)
git log --since="24 hours ago" --name-status --pretty=format:"%h|%s" --no-merges

# Output:
# b0d0c56|feat: update daily note
# M	10 - Daily Notes/2025-12-28.md
# A	Projects/New Project.md
# D	Archive/Old Note.md
#
# Status codes:
# A = Added
# M = Modified
# D = Deleted
# R = Renamed (shows R100 for full rename, R75 for partial)
# C = Copied

# Option B: Include stats (additions/deletions)
git log --since="24 hours ago" --stat --pretty=format:"%h|%s" --no-merges

# Output includes:
# 10 - Daily Notes/2025-12-28.md | 15 ++++++++++++---
```

### 3. Get Unified Diff Between Time Points

```bash
# Get all changes between yesterday midnight and now
YESTERDAY=$(date -u -v-1d +"%Y-%m-%d 00:00:00")
NOW=$(date -u +"%Y-%m-%d %H:%M:%S")

# Find commits in range
FIRST_COMMIT=$(git log --since="$YESTERDAY" --until="$NOW" --reverse --pretty=format:"%H" | head -1)
LAST_COMMIT=$(git log --since="$YESTERDAY" --until="$NOW" --pretty=format:"%H" | head -1)

# Get diff between first and last commit
git diff $FIRST_COMMIT..$LAST_COMMIT

# Alternative: Diff against yesterday's HEAD
git diff HEAD@{24.hours.ago}..HEAD
```

**Note:** `HEAD@{24.hours.ago}` works if reflog is enabled (usually is).

---

## Parsing Diff Output

### 1. Identify File-Level Changes

#### Using `--name-status`

```bash
git log --since="24 hours ago" --name-status --pretty=format:"COMMIT:%H" --no-merges
```

**Parsing strategy:**

```typescript
interface FileChange {
  status: 'A' | 'M' | 'D' | 'R' | 'C';
  path: string;
  oldPath?: string; // For renames
  commit: string;
}

function parseNameStatus(output: string): FileChange[] {
  const changes: FileChange[] = [];
  let currentCommit = '';
  
  for (const line of output.split('\n')) {
    if (line.startsWith('COMMIT:')) {
      currentCommit = line.substring(7);
      continue;
    }
    
    if (!line.trim()) continue;
    
    const parts = line.split('\t');
    const status = parts[0][0] as 'A' | 'M' | 'D' | 'R' | 'C';
    
    if (status === 'R') {
      // Rename: R100\toldpath\tnewpath
      changes.push({
        status: 'R',
        oldPath: parts[1],
        path: parts[2],
        commit: currentCommit
      });
    } else {
      changes.push({
        status,
        path: parts[1],
        commit: currentCommit
      });
    }
  }
  
  return changes;
}
```

### 2. Extract Line-Level Changes

#### Using `--unified` diff format

```bash
# Get unified diff with context
git diff --unified=3 HEAD@{24.hours.ago}..HEAD

# Output format:
# diff --git a/file.md b/file.md
# index abc123..def456 100644
# --- a/file.md
# +++ b/file.md
# @@ -10,7 +10,8 @@ Section Header
#  context line
# -deleted line
# +added line
#  context line
```

**Parsing strategy:**

```typescript
interface LineChange {
  file: string;
  hunk: {
    oldStart: number;
    oldLines: number;
    newStart: number;
    newLines: number;
  };
  deletions: string[];
  additions: string[];
  context: string[];
}

function parseUnifiedDiff(output: string): LineChange[] {
  const changes: LineChange[] = [];
  let currentFile = '';
  let currentChange: LineChange | null = null;
  
  for (const line of output.split('\n')) {
    // File header
    if (line.startsWith('diff --git')) {
      const match = line.match(/b\/(.+)$/);
      if (match) currentFile = match[1];
      continue;
    }
    
    // Hunk header: @@ -10,7 +10,8 @@ optional context
    if (line.startsWith('@@')) {
      const match = line.match(/@@ -(\d+),(\d+) \+(\d+),(\d+) @@/);
      if (match) {
        currentChange = {
          file: currentFile,
          hunk: {
            oldStart: parseInt(match[1]),
            oldLines: parseInt(match[2]),
            newStart: parseInt(match[3]),
            newLines: parseInt(match[4])
          },
          deletions: [],
          additions: [],
          context: []
        };
        changes.push(currentChange);
      }
      continue;
    }
    
    if (!currentChange) continue;
    
    // Change lines
    if (line.startsWith('-') && !line.startsWith('---')) {
      currentChange.deletions.push(line.substring(1));
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      currentChange.additions.push(line.substring(1));
    } else if (line.startsWith(' ')) {
      currentChange.context.push(line.substring(1));
    }
  }
  
  return changes;
}
```

### 3. Using `--numstat` for Quick Stats

```bash
git diff --numstat HEAD@{24.hours.ago}..HEAD

# Output format: additions\tdeletions\tfilepath
# 15	3	10 - Daily Notes/2025-12-28.md
# 42	0	Projects/New Project.md
# 0	18	Archive/Old Note.md
```

**Parsing strategy:**

```typescript
interface FileStat {
  additions: number;
  deletions: number;
  path: string;
}

function parseNumstat(output: string): FileStat[] {
  return output
    .split('\n')
    .filter(line => line.trim())
    .map(line => {
      const [additions, deletions, path] = line.split('\t');
      return {
        additions: parseInt(additions) || 0,
        deletions: parseInt(deletions) || 0,
        path
      };
    });
}
```

---

## Filtering Strategies

### 1. Exclude Digest Sections

**Problem:** Previous digests are embedded in daily notes. Need to exclude them from diff analysis.

**Solution A: Use marker comments**

```markdown
<!-- DIGEST_START -->
## Daily Digest - 2025-12-27
...
<!-- DIGEST_END -->
```

Then filter diffs:

```bash
# Get diff excluding digest sections
git diff HEAD@{24.hours.ago}..HEAD | grep -v -E '^\+.*DIGEST_START|^\+.*DIGEST_END'
```

**Solution B: Use line range filtering**

If digests are always at the top of the file:

```typescript
function excludeDigestFromDiff(filePath: string, diff: LineChange[]): LineChange[] {
  // Assume digest is always in first 50 lines
  return diff.filter(change => change.hunk.newStart > 50);
}
```

**Recommended:** Use marker comments for reliability.

### 2. Ignore `.obsidian/` Config Folder

```bash
# Exclude .obsidian folder from diff
git diff HEAD@{24.hours.ago}..HEAD -- . ':(exclude).obsidian/*'

# Alternative: Exclude multiple patterns
git diff HEAD@{24.hours.ago}..HEAD -- . \
  ':(exclude).obsidian/*' \
  ':(exclude).trash/*' \
  ':(exclude).DS_Store'
```

**Pathspec patterns:**

- `:(exclude)pattern` - Exclude matching files
- `:(glob)pattern` - Use glob matching
- `:(top)` - Match from repo root only

### 3. Ignore Whitespace-Only Changes

```bash
# Ignore all whitespace changes
git diff -w HEAD@{24.hours.ago}..HEAD

# Or: Ignore whitespace at end of lines
git diff --ignore-space-at-eol HEAD@{24.hours.ago}..HEAD

# Or: Ignore changes in amount of whitespace
git diff -b HEAD@{24.hours.ago}..HEAD
```

**Options:**
- `-w` or `--ignore-all-space` - Ignore all whitespace
- `-b` or `--ignore-space-change` - Ignore amount of whitespace
- `--ignore-blank-lines` - Ignore changes in blank lines

### 4. Combined Filtering

```bash
# Recommended command for vault analysis
git diff \
  --ignore-all-space \
  --ignore-blank-lines \
  --no-merges \
  HEAD@{24.hours.ago}..HEAD \
  -- . \
  ':(exclude).obsidian/*' \
  ':(exclude).trash/*' \
  ':(exclude).git/*'
```

---

## Handling Edge Cases

### 1. Multiple Commits Per Day

**Problem:** `obsidian-git` plugin likely auto-commits frequently (e.g., every hour).

**Solution:** Use diff range, not commit-by-commit:

```bash
# Don't do this (too granular):
for commit in $(git log --since="24 hours ago" --pretty=format:"%H"); do
  git diff $commit^..$commit
done

# Do this instead (aggregate view):
git diff HEAD@{24.hours.ago}..HEAD
```

**Rationale:** You want net changes over 24 hours, not every intermediate state.

### 2. Merge Commits

**Problem:** Merge commits can show duplicate changes or confusing diffs.

**Solution:** Always use `--no-merges`:

```bash
git log --since="24 hours ago" --no-merges --name-status
```

**Why:** Main vault should be linear. Merges indicate unusual workflow.

### 3. First Run (No Reflog)

**Problem:** `HEAD@{24.hours.ago}` fails if reflog doesn't go back 24 hours.

**Solution:** Fallback to commit-based range:

```typescript
async function getBaseCommit(): Promise<string> {
  // Try reflog first
  try {
    const result = await exec('git rev-parse HEAD@{24.hours.ago}');
    return result.trim();
  } catch {
    // Fallback: First commit from 24 hours ago
    const result = await exec(
      'git log --since="24 hours ago" --reverse --pretty=format:"%H" | head -1'
    );
    return result.trim() || 'HEAD'; // If no commits, use HEAD
  }
}
```

### 4. Empty Diff (No Changes)

**Problem:** No changes in last 24 hours.

**Solution:** Check before parsing:

```bash
# Check if there are any changes
if git diff --quiet HEAD@{24.hours.ago}..HEAD; then
  echo "No changes in last 24 hours"
  exit 0
fi
```

### 5. Renamed Files

**Problem:** Renames show as delete + add, but should be tracked as single operation.

**Solution:** Use `-M` flag to detect renames:

```bash
# Detect renames
git diff -M HEAD@{24.hours.ago}..HEAD --name-status

# Output:
# R100	Old Name.md	New Name.md
```

**Options:**
- `-M` or `--find-renames` - Detect renames (default threshold 50%)
- `-M90%` - Detect renames with 90% similarity
- `-C` - Also detect copies

---

## Performance Optimization

### 1. Large Vault Strategies

**Problem:** Vaults with 1000+ files can make full diffs slow.

**Solutions:**

#### A. Limit diff context

```bash
# Reduce context lines (default is 3)
git diff --unified=0 HEAD@{24.hours.ago}..HEAD
```

#### B. Use summary commands first

```bash
# Fast: Just file names and status
git diff --name-status HEAD@{24.hours.ago}..HEAD

# Then: Only get full diff for modified files of interest
git diff HEAD@{24.hours.ago}..HEAD -- "10 - Daily Notes/2025-12-28.md"
```

#### C. Parallel processing

```typescript
async function analyzeChanges(): Promise<AnalysisResult> {
  // Step 1: Fast file list (< 1 second)
  const files = await getChangedFiles();
  
  // Step 2: Parallel diff for each file (if needed)
  const diffs = await Promise.all(
    files.map(file => getFileDiff(file))
  );
  
  return { files, diffs };
}
```

### 2. Caching Strategies

**Problem:** Running analysis multiple times is wasteful.

**Solution:** Cache based on commit hash:

```typescript
interface CacheKey {
  baseCommit: string;
  headCommit: string;
}

const cache = new Map<string, AnalysisResult>();

async function getCachedAnalysis(): Promise<AnalysisResult> {
  const baseCommit = await getBaseCommit();
  const headCommit = await exec('git rev-parse HEAD');
  const cacheKey = `${baseCommit}..${headCommit}`;
  
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey)!;
  }
  
  const result = await analyzeChanges(baseCommit, headCommit);
  cache.set(cacheKey, result);
  return result;
}
```

### 3. Incremental Analysis

**Problem:** Overnight job should only analyze yesterday, not re-analyze old days.

**Solution:** Store last analyzed commit:

```typescript
// Store last analyzed commit in state file
interface State {
  lastAnalyzedCommit: string;
  lastAnalyzedDate: string;
}

async function incrementalAnalysis(): Promise<void> {
  const state = await loadState();
  const currentCommit = await exec('git rev-parse HEAD');
  
  if (state.lastAnalyzedCommit === currentCommit) {
    console.log('No new commits since last analysis');
    return;
  }
  
  // Analyze only new commits
  const diff = await exec(
    `git diff ${state.lastAnalyzedCommit}..${currentCommit}`
  );
  
  // Update state
  await saveState({
    lastAnalyzedCommit: currentCommit,
    lastAnalyzedDate: new Date().toISOString()
  });
}
```

---

## Implementation Recommendations

### 1. Recommended Workflow

```typescript
interface VaultAnalyzer {
  // Step 1: Get time range
  getTimeRange(): { since: string; until: string };
  
  // Step 2: Get commit range
  getCommitRange(timeRange: { since: string; until: string }): Promise<{
    base: string;
    head: string;
  }>;
  
  // Step 3: Get file-level changes (fast)
  getChangedFiles(range: { base: string; head: string }): Promise<FileChange[]>;
  
  // Step 4: Get line-level changes (slower, only for relevant files)
  getLineLevelChanges(
    range: { base: string; head: string },
    files: string[]
  ): Promise<Map<string, LineChange[]>>;
  
  // Step 5: Filter and process
  filterChanges(changes: FileChange[]): FileChange[];
  
  // Step 6: Extract content for AI analysis
  extractRelevantContent(changes: Map<string, LineChange[]>): string;
}
```

### 2. Recommended Command Pipeline

```bash
#!/bin/bash

# Configuration
SINCE="24 hours ago"
EXCLUDE_PATTERNS=(
  ".obsidian/*"
  ".trash/*"
  ".git/*"
)

# Step 1: Check for changes
if git diff --quiet "HEAD@{$SINCE}..HEAD"; then
  echo "No changes in last 24 hours"
  exit 0
fi

# Step 2: Get file-level changes
git diff --name-status --no-merges "HEAD@{$SINCE}..HEAD" \
  -- . \
  ":(exclude).obsidian/*" \
  ":(exclude).trash/*" \
  > /tmp/vault-files-changed.txt

# Step 3: Get numeric stats
git diff --numstat --no-merges "HEAD@{$SINCE}..HEAD" \
  -- . \
  ":(exclude).obsidian/*" \
  ":(exclude).trash/*" \
  > /tmp/vault-stats.txt

# Step 4: Get full diff (with whitespace filtering)
git diff \
  --unified=3 \
  --ignore-all-space \
  --ignore-blank-lines \
  --no-merges \
  -M \
  "HEAD@{$SINCE}..HEAD" \
  -- . \
  ":(exclude).obsidian/*" \
  ":(exclude).trash/*" \
  > /tmp/vault-full-diff.txt

# Step 5: Get commit log
git log \
  --since="$SINCE" \
  --no-merges \
  --pretty=format:"%h|%an|%ad|%s" \
  --date=iso \
  > /tmp/vault-commits.txt
```

### 3. TypeScript Implementation Example

```typescript
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

interface VaultChange {
  commits: CommitInfo[];
  files: FileChange[];
  stats: FileStat[];
  lineLevelChanges: Map<string, LineChange[]>;
}

class ObsidianVaultAnalyzer {
  constructor(private vaultPath: string) {}
  
  async analyzeLastDay(): Promise<VaultChange> {
    const since = '24 hours ago';
    
    // Get commits
    const commits = await this.getCommits(since);
    
    // Get file changes
    const files = await this.getFileChanges(since);
    
    // Get stats
    const stats = await this.getStats(since);
    
    // Get line-level changes for non-digest files
    const relevantFiles = files
      .filter(f => !f.path.includes('.obsidian'))
      .filter(f => f.status !== 'D') // Skip deleted files
      .map(f => f.path);
    
    const lineLevelChanges = await this.getLineLevelChanges(since, relevantFiles);
    
    return {
      commits,
      files,
      stats,
      lineLevelChanges
    };
  }
  
  private async getCommits(since: string): Promise<CommitInfo[]> {
    const { stdout } = await execAsync(
      `git -C "${this.vaultPath}" log --since="${since}" --no-merges --pretty=format:"%H|%an|%ae|%ad|%s" --date=iso`
    );
    
    return stdout
      .split('\n')
      .filter(line => line.trim())
      .map(line => {
        const [hash, author, email, date, subject] = line.split('|');
        return { hash, author, email, date, subject };
      });
  }
  
  private async getFileChanges(since: string): Promise<FileChange[]> {
    const { stdout } = await execAsync(
      `git -C "${this.vaultPath}" diff --name-status --no-merges "HEAD@{${since}}..HEAD" -- . ":(exclude).obsidian/*" ":(exclude).trash/*"`
    );
    
    return stdout
      .split('\n')
      .filter(line => line.trim())
      .map(line => {
        const parts = line.split('\t');
        return {
          status: parts[0] as 'A' | 'M' | 'D',
          path: parts[1]
        };
      });
  }
  
  private async getStats(since: string): Promise<FileStat[]> {
    const { stdout } = await execAsync(
      `git -C "${this.vaultPath}" diff --numstat --no-merges "HEAD@{${since}}..HEAD" -- . ":(exclude).obsidian/*" ":(exclude).trash/*"`
    );
    
    return stdout
      .split('\n')
      .filter(line => line.trim())
      .map(line => {
        const [additions, deletions, path] = line.split('\t');
        return {
          additions: parseInt(additions) || 0,
          deletions: parseInt(deletions) || 0,
          path
        };
      });
  }
  
  private async getLineLevelChanges(
    since: string,
    files: string[]
  ): Promise<Map<string, LineChange[]>> {
    const changes = new Map<string, LineChange[]>();
    
    for (const file of files) {
      try {
        const { stdout } = await execAsync(
          `git -C "${this.vaultPath}" diff --unified=3 -w --ignore-blank-lines "HEAD@{${since}}..HEAD" -- "${file}"`
        );
        
        const parsed = this.parseUnifiedDiff(stdout);
        if (parsed.length > 0) {
          changes.set(file, parsed);
        }
      } catch (err) {
        console.error(`Error getting diff for ${file}:`, err);
      }
    }
    
    return changes;
  }
  
  private parseUnifiedDiff(diff: string): LineChange[] {
    // Implementation from "Parsing Diff Output" section above
    // ... (see earlier parsing strategy)
  }
}

// Usage
const analyzer = new ObsidianVaultAnalyzer('/Users/andrew/obsidian');
const changes = await analyzer.analyzeLastDay();

console.log(`Found ${changes.commits.length} commits`);
console.log(`Changed files: ${changes.files.length}`);
console.log(`Total additions: ${changes.stats.reduce((sum, s) => sum + s.additions, 0)}`);
```

### 4. Error Handling

```typescript
async function safeGitOperation<T>(
  operation: () => Promise<T>,
  fallback: T
): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof Error) {
      // Handle specific git errors
      if (error.message.includes('unknown revision')) {
        console.warn('No commits in time range, using fallback');
        return fallback;
      }
      if (error.message.includes('not a git repository')) {
        throw new Error('Vault is not a git repository');
      }
    }
    
    console.error('Git operation failed:', error);
    return fallback;
  }
}

// Usage
const files = await safeGitOperation(
  () => analyzer.getFileChanges('24 hours ago'),
  [] // fallback to empty array
);
```

---

## Summary

### Key Takeaways

1. **Use `HEAD@{24.hours.ago}..HEAD`** for time-based diffs (with reflog fallback)
2. **Always use `--no-merges`** to avoid duplicate changes
3. **Filter early** with pathspec patterns: `':(exclude).obsidian/*'`
4. **Use `-w` and `--ignore-blank-lines`** to reduce noise
5. **Get file list first** (fast), then line-level diffs only for relevant files
6. **Cache results** based on commit hash to avoid redundant analysis
7. **Use markers** (e.g., `<!-- DIGEST_START -->`) to exclude digest sections

### Recommended Commands

```bash
# Fast file list with stats
git diff --name-status --numstat --no-merges \
  "HEAD@{24.hours.ago}..HEAD" \
  -- . ':(exclude).obsidian/*'

# Full diff with filtering
git diff -w --ignore-blank-lines --no-merges -M \
  "HEAD@{24.hours.ago}..HEAD" \
  -- . ':(exclude).obsidian/*' ':(exclude).trash/*'

# Commit log
git log --since="24 hours ago" --no-merges \
  --pretty=format:"%h|%an|%ad|%s" --date=iso
```

### Next Steps

1. **Implement TypeScript wrapper** around git commands
2. **Add digest marker detection** (filter out previous digests)
3. **Test with actual vault** to verify performance
4. **Integrate with AI agent** to analyze changes and generate digest
