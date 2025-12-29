# Obsidian Markdown Patterns Research

## Overview

This document summarizes Obsidian-specific markdown patterns and conventions needed to build vault automation tools. Based on official Obsidian documentation and community standards.

## 1. Wikilink Syntax

### Basic Wikilinks

Obsidian supports two link formats:

**Wikilink format (default):**
```markdown
[[Three laws of motion]]
[[Three laws of motion.md]]
```

**Markdown format:**
```markdown
[Three laws of motion](Three%20laws%20of%20motion)
[Three laws of motion](Three%20laws%20of%20motion.md)
```

**Note:** When using Markdown format, URLs must be percent-encoded (spaces become `%20`).

### Link with Aliases

```markdown
[[Internal Page|Display Name]]
```

The pipe `|` separates the actual page name from the display text.

### Link to Headings

**Same note:**
```markdown
[[#Heading Name]]
```

**Different note:**
```markdown
[[Page Name#Heading Name]]
```

**Subheadings:**
```markdown
[[Page Name#Main Heading#Subheading]]
```

**Search headers across vault:**
```markdown
[[## header]]        # Generic search
[[## team]]          # Search headers containing "team"
```

### Link to Blocks

Blocks are units of text (paragraphs, quotes, list items). Link with `#^` followed by block identifier:

```markdown
[[2023-01-01#^37066d]]
```

**Creating block identifiers:**
```markdown
This is a paragraph. ^block-id

- List item 1 ^item-1
- List item 2
```

### Invalid Characters

Links cannot contain: `# | ^ : %% [[ ]]`

These characters will break link functionality.

## 2. Frontmatter/YAML Conventions

### Properties Format

Properties are stored in YAML format at the top of files, between triple dashes:

```yaml
---
title: My Note Title
tags:
  - recipe
  - cooking
date: 2024-01-15
status: in-progress
priority: 2
---
```

### Property Types

Obsidian recognizes these property types:

1. **Text**: Simple strings
2. **List**: Array of values
3. **Number**: Numeric values
4. **Checkbox**: Boolean true/false
5. **Date**: ISO date format (YYYY-MM-DD)
6. **Date & time**: ISO datetime format
7. **Tags**: Special handling for tag arrays

### Default Properties

- `tags`: List of tags for the note
- `cssclasses`: CSS classes to apply
- `aliases`: Alternative names for the note

### Example Frontmatter

```yaml
---
title: Daily Note
date: 2025-01-15
tags:
  - daily
  - planning
status: active
priority: 1
aliases:
  - "2025-01-15"
  - "January 15"
---
```

### Important Rules

- Property names must be unique within a note
- Once a property type is set, all properties with that name use the same type vault-wide
- Properties must be at the very top of the file
- Nested properties are not supported (use source mode to view)
- No markdown formatting in property values

## 3. Backlinks

### How Backlinks Work

A backlink is a reverse reference - if Note A links to Note B, then Note B has a backlink from Note A.

```
Three laws of motion --> Isaac Newton
Isaac Newton <-- backlink -- Three laws of motion
```

### Types of Backlinks

**Linked mentions:**
- Notes that contain an internal link to the current note
- Example: `[[Current Note]]` creates a linked mention

**Unlinked mentions:**
- Occurrences of the note name without a link
- Plain text references that could become links
- Useful for discovering potential connections

### Identifying Link Targets

For automation, potential link targets can be identified by:

1. **Note names**: Look for text matching existing note names
2. **Aliases**: Check against note aliases defined in frontmatter
3. **Context**: Use NLP to find semantically related content
4. **Frequency**: Track commonly mentioned terms without links

### Implementation Considerations

```typescript
// Example: Finding unlinked mentions
function findUnlinkedMentions(note: string, vaultNotes: string[]): Match[] {
  const matches = [];
  
  for (const targetNote of vaultNotes) {
    // Search for note name (case-insensitive)
    const regex = new RegExp(`\\b${escapeRegex(targetNote)}\\b`, 'gi');
    
    // Exclude existing links [[note]]
    const content = note.replace(/\[\[.*?\]\]/g, '');
    
    // Find matches
    const results = content.matchAll(regex);
    matches.push(...results);
  }
  
  return matches;
}
```

## 4. Vault Organizational Patterns

### Common Folder Structures

**Date-based (Zettelkasten style):**
```
vault/
  Daily Notes/
    2025-01-15.md
    2025-01-16.md
  Permanent Notes/
  Literature Notes/
  Templates/
```

**Topic-based:**
```
vault/
  Projects/
  Areas/
  Resources/
  Archive/
```

**PARA Method:**
```
vault/
  Projects/     # Active projects
  Areas/        # Areas of responsibility
  Resources/    # Reference material
  Archive/      # Inactive items
```

**Numeric prefixes:**
```
vault/
  00 - Inbox/
  10 - Daily Notes/
  20 - Projects/
  30 - Areas/
  40 - Resources/
  50 - Archive/
```

### User's Structure (from context)

```
vault/
  10 - Daily Notes/
    YYYY-MM-DD.md
```

### Best Practices

- Use consistent naming conventions
- Keep folder depth minimal (2-3 levels max)
- Use index notes for folder navigation
- Tag-based organization complements folders
- Templates for consistent note structure

## 5. Embedded Content Syntax

### Embed Notes

```markdown
![[Note Name]]
```

### Embed Specific Sections

**Heading:**
```markdown
![[Note Name#Heading]]
```

**Block:**
```markdown
![[Note Name#^block-id]]
```

### Embed Images

```markdown
![[image.png]]
![[image.png|100x100]]      # With dimensions
![[image.png|100]]           # Width only (auto height)
```

**External images:**
```markdown
![Alt text|250](https://example.com/image.jpg)
```

### Embed PDFs

```markdown
![[document.pdf]]
![[document.pdf#page=3]]     # Specific page
![[document.pdf#height=400]]  # Custom height
```

### Embed Audio/Video

```markdown
![[audio.mp3]]
![[video.mp4]]
```

### Embed Lists

First, add block identifier to list:

```markdown
- Item 1
- Item 2
^my-list
```

Then embed:

```markdown
![[Note Name#^my-list]]
```

### Drag and Drop

Desktop users can drag files directly into notes to auto-embed them.

## 6. Tag Syntax

### Basic Tags

```markdown
#tag
#meeting
#project/work
```

Tags start with `#` followed by alphanumeric characters, underscores, or hyphens.

### Tag Rules

**Valid characters:**
- Letters (a-z, A-Z)
- Numbers (0-9)
- Underscore (`_`)
- Hyphen (`-`)
- Forward slash (`/`) for nested tags

**Invalid:**
- Must contain at least one non-numeric character
- No spaces (use alternatives below)
- Case-insensitive (#tag = #TAG)

**Multi-word formats:**
```markdown
#camelCase
#PascalCase
#snake_case
#kebab-case
```

### Nested Tags

Use forward slashes to create hierarchies:

```markdown
#inbox/to-read
#inbox/processing
#project/work/client-a
#project/personal
```

**Search behavior:**
- `tag:inbox` matches `#inbox` AND all nested tags (`#inbox/to-read`, etc.)
- Useful for broad categorization

### Tags in Frontmatter

```yaml
---
tags:
  - recipe
  - cooking
  - healthy
---
```

**Always format as a list** in YAML frontmatter.

### Inline vs Frontmatter Tags

**Inline tags:**
```markdown
This is a note about #cooking and #recipes.
```

**Frontmatter tags:**
```yaml
---
tags:
  - cooking
  - recipes
---
```

Both are equivalent functionally, but frontmatter keeps tags organized at the top.

## 7. Task Formats

### Standard Checkboxes

```markdown
- [ ] Incomplete task
- [x] Completed task
- [-] Cancelled task
```

### Dataview Metadata

Dataview plugin adds inline field syntax:

```markdown
- [ ] Task with [due:: 2025-01-20]
- [x] Completed [completion:: 2025-01-15]
- [ ] Task with [priority:: high]
```

### Emoji Shorthands (Tasks Plugin)

```markdown
- [ ] Due this Saturday 🗓️2025-01-20
- [x] Completed last Saturday ✅2025-01-15
- [ ] Created on ➕2025-01-01
- [ ] Start weekend 🛫2025-01-20
- [x] Scheduled ⏳2025-01-20 ✅2025-01-15
```

**Emoji mappings:**
| Emoji | Field | Meaning |
|-------|-------|---------|
| 🗓️ | due | Due date |
| ✅ | completion | Completion date |
| ➕ | created | Creation date |
| 🛫 | start | Start date |
| ⏳ | scheduled | Scheduled date |

### Task Metadata Fields (Dataview)

Implicit fields available for all tasks:

- `status`: Character inside `[ ]` brackets
- `checked`: Boolean - has non-space status
- `completed`: Boolean - marked with "x"
- `text`: Plain text of task
- `line`: Line number in file
- `path`: Full file path
- `tags`: Tags in task text
- `children`: Subtasks
- `parent`: Parent task line number

## 8. Implementation Patterns for Automation

### Parsing Daily Notes

```typescript
interface DailyNote {
  date: string;
  frontmatter: Record<string, any>;
  content: string;
  tasks: Task[];
  links: Link[];
  tags: string[];
}

function parseDailyNote(markdown: string): DailyNote {
  // 1. Extract frontmatter
  const frontmatter = extractYAML(markdown);
  
  // 2. Parse tasks (checkboxes)
  const tasks = extractTasks(markdown);
  
  // 3. Extract wikilinks
  const links = extractWikilinks(markdown);
  
  // 4. Extract tags
  const tags = extractTags(markdown);
  
  return { frontmatter, content, tasks, links, tags };
}
```

### Detecting Digest Boundaries

To exclude previous digests from analysis:

```typescript
// Option 1: Use a marker
const DIGEST_START = "<!-- DIGEST START -->";
const DIGEST_END = "<!-- DIGEST END -->";

// Option 2: Use a heading
const DIGEST_HEADING = "## 🤖 Daily Digest";

function excludeDigest(content: string): string {
  // Remove everything from digest heading to next heading
  return content.replace(
    /^## 🤖 Daily Digest\n.*?(?=\n##|\n---|\Z)/ms,
    ''
  );
}
```

### Suggesting Backlinks

```typescript
interface BacklinkSuggestion {
  text: string;          // The unlinked text
  targetNote: string;    // Note to link to
  context: string;       // Surrounding context
  confidence: number;    // 0-1 score
}

function suggestBacklinks(
  content: string,
  vaultNotes: Note[]
): BacklinkSuggestion[] {
  const suggestions = [];
  
  for (const note of vaultNotes) {
    // Check note name and aliases
    const searchTerms = [note.name, ...(note.aliases || [])];
    
    for (const term of searchTerms) {
      const regex = new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi');
      const matches = content.matchAll(regex);
      
      for (const match of matches) {
        suggestions.push({
          text: match[0],
          targetNote: note.name,
          context: extractContext(content, match.index),
          confidence: calculateConfidence(match, note)
        });
      }
    }
  }
  
  return suggestions.sort((a, b) => b.confidence - a.confidence);
}
```

### Extracting Tasks

```typescript
interface Task {
  status: 'incomplete' | 'complete' | 'cancelled';
  text: string;
  metadata: Record<string, string>;
  line: number;
}

function extractTasks(content: string): Task[] {
  const taskRegex = /^- \[([ xX\-])\] (.+)$/gm;
  const tasks = [];
  
  for (const match of content.matchAll(taskRegex)) {
    const [, statusChar, text] = match;
    
    // Parse status
    const status = statusChar === 'x' || statusChar === 'X' 
      ? 'complete' 
      : statusChar === '-' 
      ? 'cancelled' 
      : 'incomplete';
    
    // Extract inline metadata [key:: value]
    const metadata = {};
    const metadataRegex = /\[(\w+)::\s*([^\]]+)\]/g;
    
    for (const metaMatch of text.matchAll(metadataRegex)) {
      metadata[metaMatch[1]] = metaMatch[2].trim();
    }
    
    // Extract emoji dates
    const emojiDates = {
      '🗓️': 'due',
      '✅': 'completion',
      '➕': 'created',
      '🛫': 'start',
      '⏳': 'scheduled'
    };
    
    for (const [emoji, field] of Object.entries(emojiDates)) {
      const dateRegex = new RegExp(`${emoji}(\\d{4}-\\d{2}-\\d{2})`);
      const dateMatch = text.match(dateRegex);
      if (dateMatch) {
        metadata[field] = dateMatch[1];
      }
    }
    
    tasks.push({
      status,
      text: text.replace(/\[.*?\]/g, '').trim(), // Clean metadata
      metadata,
      line: getLineNumber(content, match.index)
    });
  }
  
  return tasks;
}
```

## 9. Key Considerations for Vault Automation

### File Watching

- Monitor `10 - Daily Notes/` directory
- Track `.md` file changes
- Handle file renames (Obsidian auto-updates links)
- Respect `.obsidian/` config directory

### Link Update Safety

- Obsidian can auto-update links when files are renamed
- External tools should coordinate with Obsidian
- Use file locking or check for Obsidian processes
- Consider using Obsidian API if available

### Frontmatter Preservation

```typescript
function updateFrontmatter(
  content: string,
  updates: Record<string, any>
): string {
  const { frontmatter, body } = parseFrontmatter(content);
  const merged = { ...frontmatter, ...updates };
  
  return `---\n${yaml.stringify(merged)}---\n\n${body}`;
}
```

### Digest Insertion

```typescript
function prependDigest(
  dailyNote: string,
  digest: string
): string {
  const { frontmatter, body } = parseFrontmatter(dailyNote);
  
  const digestSection = `
## 🤖 Daily Digest

${digest}

---

`.trim();
  
  return `---\n${yaml.stringify(frontmatter)}---\n\n${digestSection}\n\n${body}`;
}
```

### Search Exclusions

When analyzing vault changes, exclude:

- `.obsidian/` directory (config files)
- `.trash/` directory (deleted files)
- Template files
- Previous digest sections
- Archived notes (if desired)

### Performance

For large vaults:

- Index note names and aliases
- Cache parsed frontmatter
- Use incremental parsing (only changed files)
- Limit backlink suggestions to high-confidence matches
- Debounce file watch events

## References

- [Obsidian Internal Links Documentation](https://help.obsidian.md/Linking+notes+and+files/Internal+links)
- [Obsidian Properties Documentation](https://help.obsidian.md/Editing+and+formatting/Properties)
- [Obsidian Tags Documentation](https://help.obsidian.md/Editing+and+formatting/Tags)
- [Obsidian Embed Files Documentation](https://help.obsidian.md/Linking+notes+and+files/Embed+files)
- [Obsidian Backlinks Plugin](https://help.obsidian.md/Plugins/Backlinks)
- [Dataview Plugin - Task Metadata](https://blacksmithgu.github.io/obsidian-dataview/)
