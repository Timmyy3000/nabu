import { describe, expect, it } from 'vitest'
import { applyNoteEdit } from './edit-note'

const doc = `---
title: Plan
---
# Plan

Intro.

## Decisions

- first

### Detail

nested

## Notes

\`\`\`md
## Decisions
not a heading
\`\`\`
tail
`

describe('applyNoteEdit', () => {
  it('appends to the end of the note', () => {
    expect(applyNoteEdit('a\n', { operation: 'append', content: 'b' })).toBe('a\nb\n')
  })

  it('prepends after frontmatter', () => {
    expect(applyNoteEdit('---\nt: 1\n---\nbody\n', { operation: 'prepend', content: 'top' })).toBe('---\nt: 1\n---\ntop\nbody\n')
    expect(applyNoteEdit('body', { operation: 'prepend', content: 'top' })).toBe('top\nbody')
    expect(applyNoteEdit('---\r\nt: 1\r\n---\r\nbody\r\n', { operation: 'prepend', content: 'top' })).toBe('---\r\nt: 1\r\n---\r\ntop\nbody\r\n')
  })

  it('appends to the end of a section including its subsections', () => {
    const out = applyNoteEdit(doc, { operation: 'append', section: 'decisions', content: '- second' })
    expect(out).toContain('nested\n- second\n\n## Notes')
  })

  it('prepends right under the section heading', () => {
    const out = applyNoteEdit(doc, { operation: 'prepend', section: 'Decisions', content: '- zeroth' })
    expect(out).toContain('## Decisions\n- zeroth\n\n- first')
  })

  it('replaces a section body and keeps its heading', () => {
    const out = applyNoteEdit(doc, { operation: 'replace_section', section: '## Decisions', content: '- only' })
    expect(out).toContain('## Decisions\n- only\n\n## Notes')
    expect(out).not.toContain('nested')
  })

  it('ignores headings inside code fences', () => {
    const out = applyNoteEdit(doc, { operation: 'append', section: 'Notes', content: 'end' })
    expect(out.endsWith('tail\nend\n')).toBe(true)
    expect(out).toContain('## Decisions\nnot a heading')
  })

  it('find_replace requires the exact expected number of matches', () => {
    expect(applyNoteEdit('x y x', { operation: 'find_replace', find: 'y', content: 'z' })).toBe('x z x')
    expect(applyNoteEdit('x y x', { operation: 'find_replace', find: 'x', content: 'z', expectedReplacements: 2 })).toBe('z y z')
    expect(() => applyNoteEdit('x y x', { operation: 'find_replace', find: 'x', content: 'z' })).toThrow(/found 2/)
    expect(() => applyNoteEdit('x', { operation: 'find_replace', find: 'q', content: 'z' })).toThrow(/found 0/)
  })

  it('replaces literally, without $ patterns', () => {
    expect(applyNoteEdit('a', { operation: 'find_replace', find: 'a', content: '$&$1' })).toBe('$&$1')
  })

  it('rejects missing or ambiguous sections and bad input', () => {
    expect(() => applyNoteEdit(doc, { operation: 'replace_section', section: 'Nope', content: 'x' })).toThrow(/not found/)
    expect(() => applyNoteEdit('## A\n## A\n', { operation: 'append', section: 'A', content: 'x' })).toThrow(/2 sections/)
    expect(() => applyNoteEdit(doc, { operation: 'replace_section', content: 'x' })).toThrow(/section is required/)
    expect(() => applyNoteEdit(doc, { operation: 'find_replace', content: 'x' })).toThrow(/find is required/)
  })
})
