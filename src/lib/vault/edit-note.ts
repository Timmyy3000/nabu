export type NoteEdit = {
  operation: 'append' | 'prepend' | 'find_replace' | 'replace_section'
  content: string
  section?: string
  find?: string
  expectedReplacements?: number
}

export class NoteEditError extends Error {}

type Heading = { line: number; level: number; text: string }

function headings(lines: string[]): Heading[] {
  const found: Heading[] = []
  let fence: string | null = null
  lines.forEach((line, index) => {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      if (!fence) fence = marker[0]
      else if (marker[0] === fence) fence = null
      return
    }
    const match = !fence && /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (match) found.push({ line: index, level: match[1].length, text: match[2] })
  })
  return found
}

function findSection(lines: string[], section: string): { start: number; end: number } {
  const wanted = section.replace(/^\s*#+\s*/, '').trim().toLowerCase()
  const all = headings(lines)
  const matches = all.filter((h) => h.text.toLowerCase() === wanted)
  if (matches.length === 0) throw new NoteEditError(`Section not found: ${section}`)
  if (matches.length > 1) throw new NoteEditError(`Section is ambiguous: ${matches.length} sections named ${section}`)
  const [heading] = matches
  const next = all.find((h) => h.line > heading.line && h.level <= heading.level)
  return { start: heading.line, end: next ? next.line : lines.length }
}

function frontmatterEnd(lines: string[]): number {
  if (lines[0]?.trimEnd() !== '---') return 0
  const close = lines.findIndex((line, index) => index > 0 && line.trimEnd() === '---')
  return close === -1 ? 0 : close + 1
}

/** Apply a targeted edit to raw note markdown. Throws NoteEditError when the edit cannot apply unambiguously. */
export function applyNoteEdit(raw: string, edit: NoteEdit): string {
  if (edit.operation === 'find_replace') {
    if (!edit.find) throw new NoteEditError('find is required for find_replace')
    const count = raw.split(edit.find).length - 1
    const expected = edit.expectedReplacements ?? 1
    if (count !== expected) throw new NoteEditError(`Expected ${expected} match(es) for find text, found ${count}`)
    return raw.split(edit.find).join(edit.content)
  }

  const lines = raw.split('\n')
  const contentLines = edit.content.split('\n')

  if (!edit.section) {
    if (edit.operation === 'replace_section') throw new NoteEditError('section is required for replace_section')
    if (edit.operation === 'append') return `${raw.replace(/\n+$/, '')}\n${edit.content}\n`
    lines.splice(frontmatterEnd(lines), 0, ...contentLines)
    return lines.join('\n')
  }

  const { start, end } = findSection(lines, edit.section)
  if (edit.operation === 'prepend') {
    lines.splice(start + 1, 0, ...contentLines)
  } else if (edit.operation === 'replace_section') {
    lines.splice(start + 1, end - start - 1, ...contentLines, '')
  } else {
    let last = end - 1
    while (last > start && lines[last].trim() === '') last--
    lines.splice(last + 1, 0, ...contentLines)
  }
  return lines.join('\n')
}
