import { describe, expect, test } from 'bun:test'
import { MarkdownTaskParser } from './task-parser'
import type { Task, ParserConfig } from './task-parser'

describe('MarkdownTaskParser', () => {
  describe('basic checkbox parsing', () => {
    test('parses pending task', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Simple task'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('Simple task')
      expect(tasks[0].status).toBe('pending')
      expect(tasks[0].id).toBe('test.md:1')
    })

    test('parses completed task', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [x] Completed task'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].status).toBe('completed')
    })

    test('parses cancelled task', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [-] Cancelled task'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].status).toBe('cancelled')
    })

    test('parses custom status character', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [>] Custom status'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].status).toBe('custom')
    })

    test('parses multiple tasks', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Task 1
- [x] Task 2
- [ ] Task 3`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(3)
      expect(tasks[0].title).toBe('Task 1')
      expect(tasks[1].title).toBe('Task 2')
      expect(tasks[2].title).toBe('Task 3')
    })

    test('ignores non-task lines', () => {
      const parser = new MarkdownTaskParser()
      const content = `# Heading
Regular text
- Not a task
- [ ] This is a task`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('This is a task')
    })
  })

  describe('Dataview inline field parsing', () => {
    test('extracts priority field', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [priority:: high]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.priority).toBe('high')
      expect(tasks[0].customFields.priority).toBe('high')
    })

    test('extracts due date field', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [due:: 2024-01-15]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.due).toEqual(new Date('2024-01-15'))
    })

    test('extracts multiple inline fields', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [priority:: high] [project:: blog]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.priority).toBe('high')
      expect(tasks[0].customFields.project).toBe('blog')
    })

    test('strips inline fields from title', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task with metadata [priority:: high]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('Task with metadata')
    })

    test('handles custom fields', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [estimate:: 2h] [assignee:: @john]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].customFields.estimate).toBe('2h')
      expect(tasks[0].customFields.assignee).toBe('@john')
    })
  })

  describe('emoji shorthand parsing', () => {
    test('parses due date emoji', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task 🗓️2024-01-15'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.due).toEqual(new Date('2024-01-15'))
    })

    test('parses completion date emoji', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [x] Task ✅2024-01-15'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.completion).toEqual(new Date('2024-01-15'))
    })

    test('parses created date emoji', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task ➕2024-01-15'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.created).toEqual(new Date('2024-01-15'))
    })

    test('parses start date emoji', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task 🛫2024-01-15'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.start).toEqual(new Date('2024-01-15'))
    })

    test('parses scheduled date emoji', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task ⏳2024-01-15'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.scheduled).toEqual(new Date('2024-01-15'))
    })

    test('strips emoji shorthands from title', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task with date 🗓️2024-01-15'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('Task with date')
    })

    test('emoji takes precedence over inline field', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task 🗓️2024-01-15 [due:: 2024-01-20]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.due).toEqual(new Date('2024-01-15'))
    })
  })

  describe('tag parsing', () => {
    test('extracts single tag', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task #work'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.tags).toEqual(['work'])
    })

    test('extracts multiple tags', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task #work #urgent'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.tags).toEqual(['work', 'urgent'])
    })

    test('extracts nested tags', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task #project/work #priority/high'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.tags).toEqual(['project/work', 'priority/high'])
    })

    test('keeps tags in title', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task #work'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('Task #work')
    })
  })

  describe('wiki link parsing', () => {
    test('extracts simple wiki link', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [[link]]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.links).toEqual(['link'])
    })

    test('extracts wiki link with alias', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [[link|alias]]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.links).toEqual(['link'])
    })

    test('extracts multiple wiki links', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [[link1]] and [[link2]]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.links).toEqual(['link1', 'link2'])
    })

    test('keeps wiki links in title', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [[link]]'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('Task [[link]]')
    })
  })

  describe('task hierarchy', () => {
    test('identifies parent-child relationships', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Parent
  - [ ] Child 1
  - [ ] Child 2`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(3)
      expect(tasks[0].metadata.parentLine).toBeNull()
      expect(tasks[0].metadata.childLines).toEqual([2, 3])
      expect(tasks[1].metadata.parentLine).toBe(1)
      expect(tasks[2].metadata.parentLine).toBe(1)
    })

    test('calculates indentation levels', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Level 0
  - [ ] Level 1
    - [ ] Level 2`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(3)
      expect(tasks[0].metadata.indentLevel).toBe(0)
      expect(tasks[1].metadata.indentLevel).toBe(1)
      expect(tasks[2].metadata.indentLevel).toBe(2)
    })

    test('handles multiple root tasks', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Root 1
  - [ ] Child 1
- [ ] Root 2
  - [ ] Child 2`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(4)
      expect(tasks[0].metadata.parentLine).toBeNull()
      expect(tasks[2].metadata.parentLine).toBeNull()
    })
  })

  describe('source metadata', () => {
    test('captures line numbers', () => {
      const parser = new MarkdownTaskParser()
      const content = `# Heading
- [ ] Task 1
- [ ] Task 2`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(2)
      expect(tasks[0].source.line).toBe(2)
      expect(tasks[1].source.line).toBe(3)
    })

    test('captures section heading', () => {
      const parser = new MarkdownTaskParser()
      const content = `## Work Tasks
- [ ] Task in section`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].source.section).toBe('Work Tasks')
    })

    test('captures block ID', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task with block ^block-123'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].source.blockId).toBe('block-123')
    })

    test('strips block ID from title', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task with block ^block-123'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('Task with block')
    })

    test('captures raw text', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [priority:: high] #work'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].source.rawText).toBe('- [ ] Task [priority:: high] #work')
    })
  })

  describe('frontmatter integration', () => {
    test('includes frontmatter in obsidian metadata', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task'
      const frontmatter = { author: 'John', date: '2024-01-15' }
      const tasks = parser.parse('test.md', content, frontmatter)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].obsidian.frontmatter).toEqual(frontmatter)
    })

    test('works without frontmatter', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].obsidian.frontmatter).toEqual({})
    })
  })

  describe('edge cases', () => {
    test('handles empty content', () => {
      const parser = new MarkdownTaskParser()
      const tasks = parser.parse('test.md', '')

      expect(tasks).toEqual([])
    })

    test('handles task with no title', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] '
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('')
    })

    test('handles malformed inline field', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task [priority:: high'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.priority).toBeNull()
    })

    test('handles invalid date format', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task 🗓️2024-13-45'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.due).toBeNull()
    })

    test('handles mixed valid and invalid dates', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Task 🗓️2024-01-15 ✅invalid-date'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].dates.due).toEqual(new Date('2024-01-15'))
      expect(tasks[0].dates.completion).toBeNull()
    })

    test('handles orphaned subtask', () => {
      const parser = new MarkdownTaskParser()
      const content = '  - [ ] Indented task with no parent'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].metadata.parentLine).toBeNull()
      expect(tasks[0].metadata.indentLevel).toBe(1)
    })
  })

  describe('configuration', () => {
    test('respects includeCompleted config', () => {
      const parser = new MarkdownTaskParser({ includeCompleted: false })
      const content = `- [ ] Pending
- [x] Completed`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].status).toBe('pending')
    })

    test('respects minIndentLevel config', () => {
      const parser = new MarkdownTaskParser({ minIndentLevel: 1 })
      const content = `- [ ] Root
  - [ ] Child`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('Child')
    })

    test('respects maxIndentLevel config', () => {
      const parser = new MarkdownTaskParser({ maxIndentLevel: 0 })
      const content = `- [ ] Root
  - [ ] Child`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0].title).toBe('Root')
    })

    test('respects parseHierarchy config', () => {
      const parser = new MarkdownTaskParser({ parseHierarchy: false })
      const content = `- [ ] Parent
  - [ ] Child`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(2)
      expect(tasks[0].metadata.childLines).toEqual([])
      expect(tasks[1].metadata.parentLine).toBeNull()
    })
  })

  describe('complex real-world examples', () => {
    test('parses comprehensive task with all features', () => {
      const parser = new MarkdownTaskParser()
      const content =
        '- [ ] Review pull requests [priority:: high] 🗓️2024-01-15 #work [[PR-123]] ^pr-review'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      const task = tasks[0]
      expect(task.title).toBe('Review pull requests #work [[PR-123]]')
      expect(task.metadata.priority).toBe('high')
      expect(task.dates.due).toEqual(new Date('2024-01-15'))
      expect(task.metadata.tags).toEqual(['work'])
      expect(task.metadata.links).toEqual(['PR-123'])
      expect(task.source.blockId).toBe('pr-review')
    })

    test('parses daily note structure', () => {
      const parser = new MarkdownTaskParser()
      const content = `---
author: John Doe
date: 2024-01-15
---

# Daily Note for 2024-01-15

## Tasks
- [ ] Review pull requests [priority:: high] #work
- [x] Morning workout ✅2024-01-15 🗓️2024-01-15
- [ ] Call mom 🗓️2024-01-16
  - [ ] Ask about recipes
  - [ ] Discuss vacation plans

## Notes
Some regular text.`

      const frontmatter = {
        author: 'John Doe',
        date: '2024-01-15',
      }
      const tasks = parser.parse('daily/2024-01-15.md', content, frontmatter)

      expect(tasks).toHaveLength(5)
      expect(tasks[0].title).toBe('Review pull requests #work')
      expect(tasks[0].source.section).toBe('Tasks')
      expect(tasks[1].status).toBe('completed')
      expect(tasks[2].metadata.childLines).toEqual([12, 13])
      expect(tasks[3].metadata.parentLine).toBe(11)
    })
  })

  describe('task description parsing', () => {
    test('parses indented continuation line as description', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Add Command+K menu to [[Remy]]
	It should support searching threads and tasks.`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0]!.title).toBe('Add Command+K menu to [[Remy]]')
      expect(tasks[0]!.description).toBe('It should support searching threads and tasks.')
    })

    test('parses multiple continuation lines as description', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Complex task
	First line of description.
	Second line of description.`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0]!.description).toBe('First line of description.\nSecond line of description.')
    })

    test('stops description at next task', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Task one
	Description for task one
- [ ] Task two`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(2)
      expect(tasks[0]!.description).toBe('Description for task one')
      expect(tasks[1]!.description).toBeNull()
    })

    test('stops description at heading', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Task with description
	Some description text
## Next Section`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0]!.description).toBe('Some description text')
    })

    test('handles task with no description', () => {
      const parser = new MarkdownTaskParser()
      const content = '- [ ] Simple task without description'
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0]!.description).toBeNull()
    })

    test('distinguishes description from subtasks', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Parent task
	This is a description
	- [ ] This is a subtask`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(2)
      expect(tasks[0]!.title).toBe('Parent task')
      expect(tasks[0]!.description).toBe('This is a description')
      expect(tasks[1]!.title).toBe('This is a subtask')
    })

    test('updates lineCount for multi-line tasks', () => {
      const parser = new MarkdownTaskParser()
      const content = `- [ ] Task with description
	Line 1
	Line 2`
      const tasks = parser.parse('test.md', content)

      expect(tasks).toHaveLength(1)
      expect(tasks[0]!.source.lineCount).toBe(3)
    })
  })
})
