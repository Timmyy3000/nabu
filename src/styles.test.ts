import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'

const stylesheet = readFileSync('src/styles.css', 'utf8')

const tailwindListReset = `
  ol,
  ul,
  menu {
    list-style: none;
    margin: 0;
    padding: 0;
  }
`

function getComputedLists() {
  const lists = [...document.querySelectorAll<HTMLOListElement | HTMLUListElement>('.note-markdown ol, .note-markdown ul')]

  return lists.map((list) => ({
    tagName: list.tagName,
    style: window.getComputedStyle(list),
  }))
}

function loadStylesheet() {
  const style = document.createElement('style')
  style.dataset.testReadingViewStyles = 'true'
  style.textContent = `${tailwindListReset}\n${stylesheet.replace(/^@import[^;]+;\s*/, '')}`
  document.head.append(style)
}

describe('reading-view heading and table styles', () => {
  afterEach(() => {
    document.head.querySelector('[data-test-reading-view-styles]')?.remove()
    document.body.innerHTML = ''
  })

  it('gives note headings a descending scale instead of one shared label style', () => {
    loadStylesheet()
    document.body.innerHTML = '<div class="note-markdown"><h1>a</h1><h2>b</h2><h3>c</h3><p>d</p></div>'

    const size = (selector: string) => Number.parseFloat(window.getComputedStyle(document.querySelector(`.note-markdown ${selector}`)!).fontSize)

    expect(size('h1')).toBeGreaterThan(size('h2'))
    expect(size('h2')).toBeGreaterThan(size('h3'))
    expect(size('h3')).toBeGreaterThan(size('p'))
    expect(window.getComputedStyle(document.querySelector('.note-markdown h2')!).textTransform).not.toBe('uppercase')
  })

  it('pads and rules table cells after the Tailwind reset', () => {
    loadStylesheet()
    document.body.innerHTML = '<div class="note-markdown"><table><tbody><tr><td>cell</td></tr></tbody></table></div>'

    const cell = window.getComputedStyle(document.querySelector('.note-markdown td')!)
    expect(cell.paddingLeft).toBe('12px')
    expect(cell.borderBottomStyle).toBe('solid')
  })
})

describe('reading-view Markdown list styles', () => {
  afterEach(() => {
    document.head.querySelector('[data-test-reading-view-styles]')?.remove()
    document.body.innerHTML = ''
  })

  it('restores markers and indentation after the Tailwind list reset', () => {
    const style = document.createElement('style')
    style.dataset.testReadingViewStyles = 'true'
    style.textContent = `${tailwindListReset}\n${stylesheet.replace(/^@import[^;]+;\s*/, '')}`
    document.head.append(style)
    document.body.innerHTML = `
      <div class="note-markdown">
        <ol>
          <li>First ordered item</li>
          <li>Second ordered item
            <ul>
              <li>Nested unordered item</li>
            </ul>
          </li>
        </ol>
        <ul>
          <li>First unordered item</li>
          <li>Second unordered item
            <ol>
              <li>Nested ordered item</li>
            </ol>
          </li>
        </ul>
      </div>
    `

    const lists = getComputedLists()
    const orderedLists = lists.filter(({ tagName }) => tagName === 'OL')
    const unorderedLists = lists.filter(({ tagName }) => tagName === 'UL')

    expect(orderedLists).toHaveLength(2)
    expect(unorderedLists).toHaveLength(2)
    expect(orderedLists.every(({ style }) => style.listStyleType === 'decimal')).toBe(true)
    expect(unorderedLists.every(({ style }) => style.listStyleType === 'disc')).toBe(true)
    expect(lists.every(({ style }) => style.paddingLeft === '22px')).toBe(true)
    expect(lists.every(({ style }) => style.marginTop === '16px' && style.marginBottom === '16px')).toBe(true)
  })
})
