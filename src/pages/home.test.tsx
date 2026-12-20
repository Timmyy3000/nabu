// @vitest-environment jsdom

import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HomePage } from './home'

const navigate = vi.hoisted(() => vi.fn())
const invalidate = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/react-router', () => ({
  useBlocker: vi.fn(),
  useRouter: () => ({ invalidate }),
  Link: ({ children, to, search, ...props }: ComponentProps<'a'> & { to?: string; search?: unknown }) => {
    const href = typeof to === 'string' ? to : '/'
    const previousSearch = {
      folder: 'prev-folder',
      note: 'prev-note',
      q: 'prev-q',
      searchPath: 'prev-path',
      searchTag: 'prev-tag',
    }
    const nextSearch = typeof search === 'function' ? search(previousSearch) : null

    return (
      <a
        {...props}
        href={href}
        data-search={typeof search === 'function' ? 'fn' : undefined}
        data-search-value={nextSearch ? JSON.stringify(nextSearch) : undefined}
      >
        {children}
      </a>
    )
  },
  useNavigate: () => navigate,
}))

const writeText = vi.fn().mockResolvedValue(undefined)

function buildBrowseFixture() {
  return {
    tree: {
      path: '',
      name: '',
      directNoteCount: 0,
      noteCount: 2,
      children: [
        {
          path: 'ideas',
          name: 'ideas',
          directNoteCount: 2,
          noteCount: 2,
          children: [],
        },
      ],
    },
    folder: {
      path: 'ideas',
      name: 'ideas',
      folders: [],
      notes: [
        {
          id: 'ideas/alpha.md',
          relPath: 'ideas/alpha.md',
          slug: 'alpha',
          title: 'alpha',
          summary: 'first real agent-driven session in nabu.',
          tags: ['ai', 'alpha'],
          createdAt: '2026-04-13T00:00:00.000Z',
          updatedAt: '2026-04-14T00:00:00.000Z',
        },
      ],
    },
    selectedNoteSlug: 'alpha',
    note: {
      id: 'ideas/alpha.md',
      relPath: 'ideas/alpha.md',
      slug: 'alpha',
      title: 'alpha',
      summary: 'first real agent-driven session in nabu.',
      tags: ['ai', 'alpha'],
      authors: ['Claude'],
      source: 'https://usedocsyde.com',
      references: ['projects/roadmap.md', 'ideas/beta.md'],
      createdAt: '2026-04-13T00:00:00.000Z',
      updatedAt: '2026-04-14T00:00:00.000Z',
      frontmatter: {
        status: 'draft',
        confidence: 'high',
      },
      rawMarkdown: '# Alpha\n\nSee [[beta]] and [Roadmap Doc](../projects/roadmap.md).',
      rawContentHash: 'alpha-raw-hash',
      body: '# Alpha\n\nSee [[beta]] and [Roadmap Doc](../projects/roadmap.md).',
      outgoingLinks: [
        {
          raw: '[[beta]]',
          kind: 'wiki',
          text: null,
          target: 'beta',
          resolved: true,
          targetRelPath: 'ideas/beta.md',
          targetSlug: 'beta',
          targetTitle: 'Beta',
        },
        {
          raw: '[Roadmap Doc](../projects/roadmap.md)',
          kind: 'markdown',
          text: 'Roadmap Doc',
          target: '../projects/roadmap.md',
          resolved: true,
          targetRelPath: 'projects/roadmap.md',
          targetSlug: 'roadmap',
          targetTitle: 'Roadmap',
        },
      ],
      backlinks: [
        {
          sourceRelPath: 'projects/roadmap.md',
          sourceSlug: 'roadmap',
          sourceTitle: 'Roadmap',
          kind: 'markdown',
          text: 'Alpha',
          raw: '[Alpha](../ideas/alpha.md)',
        },
      ],
    },
    noteNeighborhood: {
      note: {
        relPath: 'ideas/alpha.md',
        slug: 'alpha',
        title: 'alpha',
      },
      outgoing: [
        {
          raw: '[[beta]]',
          kind: 'wiki',
          text: null,
          target: 'beta',
          targetRelPath: 'ideas/beta.md',
          targetSlug: 'beta',
          targetTitle: 'Beta',
        },
        {
          raw: '[Roadmap](../projects/roadmap.md)',
          kind: 'markdown',
          text: 'Roadmap',
          target: '../projects/roadmap.md',
          targetRelPath: 'projects/roadmap.md',
          targetSlug: 'roadmap',
          targetTitle: 'Roadmap',
        },
      ],
      backlinks: [
        {
          sourceRelPath: 'projects/roadmap.md',
          sourceSlug: 'roadmap',
          sourceTitle: 'Roadmap',
          kind: 'markdown',
          text: 'Alpha',
          raw: '[Alpha](../ideas/alpha.md)',
        },
      ],
      unresolvedOutgoing: [
        {
          raw: '[[missing-note]]',
          kind: 'wiki',
          text: null,
          target: 'missing-note',
          resolved: false,
          targetRelPath: null,
          targetSlug: null,
        },
      ],
      relatedNotes: [
        {
          relPath: 'projects/roadmap.md',
          slug: 'roadmap',
          title: 'Roadmap',
          connectionCount: 2,
          reasons: ['backlink', 'shared-folder'],
        },
      ],
      stats: {
        outgoingResolvedCount: 2,
        backlinkCount: 1,
        unresolvedOutgoingCount: 1,
      },
    },
  }
}

beforeEach(() => {
  navigate.mockClear()
  invalidate.mockReset()
  invalidate.mockResolvedValue(undefined)
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  writeText.mockClear()
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  vi.useRealTimers()
})

function noteOnDisk(rawContentHash: string) {
  return new Response(JSON.stringify({ note: { rawMarkdown: '# Alpha\n\nWritten by an agent.', rawContentHash } }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

describe('HomePage', () => {
  it('skip link brings the reader back on phones and focuses it', () => {
    const { container } = render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    const shell = container.querySelector('.vault-shell')
    fireEvent.click(screen.getByRole('button', { name: /folders/i }))
    expect(shell).toHaveAttribute('data-pane', 'tree')

    fireEvent.click(screen.getByRole('link', { name: /skip to note/i }))

    expect(shell).toHaveAttribute('data-pane', 'reader')
    expect(document.activeElement).toBe(container.querySelector('#reader'))
  })

  it('renders the redesigned browse UI when no query is active', () => {
    const { container } = render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)

    expect(screen.getByLabelText(/𒀭 nabu/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'settings' })).toHaveAttribute('href', '/settings/agents')
    expect(screen.getByRole('heading', { name: /ideas/i })).toBeInTheDocument()
    const breadcrumbs = within(screen.getByRole('navigation', { name: 'breadcrumbs' }))
    expect(breadcrumbs.getByRole('link', { name: 'ideas' })).toBeInTheDocument()
    expect(breadcrumbs.getByText('alpha.md')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /skip to note/i })).toHaveAttribute('href', '#reader')
    expect(screen.getByRole('heading', { name: 'alpha' })).toBeInTheDocument()
    expect(screen.getAllByText('first real agent-driven session in nabu.').length).toBeGreaterThanOrEqual(1)
    expect(container.querySelector('.vault-shell')).toBeTruthy()
    expect(container.querySelectorAll('.vault-pane')).toHaveLength(3)
    expect(container.querySelector('.vault-reader')).toBeTruthy()
  })

  it('does not repeat the title when the body opens with blank lines before its heading', () => {
    const browse = buildBrowseFixture()
    browse.note.body = '\n\n# Alpha\n\nBody text.'

    render(<HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" />)

    expect(screen.getAllByRole('heading', { name: /^alpha$/i })).toHaveLength(1)
    expect(screen.getByText('Body text.')).toBeInTheDocument()
  })

  it('marks unresolved wiki links instead of printing raw brackets', () => {
    const browse = buildBrowseFixture()
    browse.note.body = '# Alpha\n\nSee [[missing-spec]] soon.'
    browse.note.outgoingLinks = [
      {
        raw: '[[missing-spec]]',
        kind: 'wiki',
        text: null,
        target: 'missing-spec',
        resolved: false,
        targetRelPath: null,
        targetSlug: null,
      } as never,
    ]

    const { container } = render(<HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" />)
    const mark = container.querySelector('.note-markdown .unresolved-link')

    expect(mark).toHaveTextContent('missing-spec')
    expect(container.querySelector('.note-markdown')).not.toHaveTextContent('[[missing-spec]]')
    expect(container.querySelector('.note-markdown a')).toBeNull()
  })

  it('preserves flat and nested ordered and unordered list structure in the reading view', () => {
    const browse = buildBrowseFixture()
    const markdown = `## Ordered list

1. First item
2. Second item
   - Nested bullet
   - Nested bullet
3. Third item

## Unordered list

- First item
- Second item
  1. Nested ordered item
     - Deep bullet
- Third item`
    browse.note.body = markdown
    browse.note.rawMarkdown = markdown

    const { container } = render(<HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" />)
    const noteMarkdown = container.querySelector('.note-markdown')
    const topLevelLists = Array.from(noteMarkdown?.children ?? []).filter((child) => child.tagName === 'OL' || child.tagName === 'UL')

    expect(topLevelLists.map((list) => list.tagName)).toEqual(['OL', 'UL'])

    const [ordered, unordered] = topLevelLists
    expect(ordered.children).toHaveLength(3)
    expect(unordered.children).toHaveLength(3)
    expect(ordered.querySelector('li:nth-child(2) > ul')?.children).toHaveLength(2)
    expect(unordered.querySelector('li:nth-child(2) > ol')?.children).toHaveLength(1)
    expect(unordered.querySelector('li:nth-child(2) > ol li > ul')).toHaveTextContent('Deep bullet')
  })

  it('copies the canonical note path when the path label is clicked', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)

    fireEvent.click(screen.getByRole('button', { name: /copy note path/i }))

    expect(writeText).toHaveBeenCalledWith('ideas/alpha.md')
    expect(screen.getByRole('button', { name: /copy note path/i })).toHaveTextContent('copied')
  })

  it('enters explicit-save Markdown editing mode with the exact source', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)

    fireEvent.click(screen.getByRole('button', { name: /edit note/i }))

    expect(screen.getByRole('textbox', { name: /markdown editor/i })).toHaveValue(
      '# Alpha\n\nSee [[beta]] and [Roadmap Doc](../projects/roadmap.md).',
    )
    expect(screen.getByRole('button', { name: /save/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cancel/i })).toBeInTheDocument()
  })

  it('saves the exact Markdown source with the raw revision and refreshes the route', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          updated: true,
          note: {
            ...buildBrowseFixture().note,
            rawMarkdown: '# Alpha\n\nEdited.',
            rawContentHash: 'edited-raw-hash',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    fireEvent.click(screen.getByRole('button', { name: /edit note/i }))
    fireEvent.change(screen.getByRole('textbox', { name: /markdown editor/i }), { target: { value: '# Alpha\n\nEdited.' } })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

    await screen.findByRole('button', { name: /edit note/i })

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/vault/notes/by-path',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          path: 'ideas/alpha.md',
          rawMarkdown: '# Alpha\n\nEdited.',
          expectedRawContentHash: 'alpha-raw-hash',
        }),
      }),
    )
  })

  it('keeps the draft visible when the raw revision is stale', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Note changed since it was read; retry with the latest rawContentHash' }), {
        status: 409,
        headers: { 'content-type': 'application/json' },
      }),
    )
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          note: {
            rawMarkdown: '# Alpha\n\nLatest from agent.',
            rawContentHash: 'latest-raw-hash',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    fireEvent.click(screen.getByRole('button', { name: /edit note/i }))
    fireEvent.change(screen.getByRole('textbox', { name: /markdown editor/i }), { target: { value: '# Alpha\n\nDraft survives.' } })
    fireEvent.click(screen.getByRole('button', { name: /^save$/i }))

    expect(await screen.findByText(/changed since it was read/i)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /markdown editor/i })).toHaveValue('# Alpha\n\nDraft survives.')

    fireEvent.click(screen.getByRole('button', { name: /reload latest/i }))

    expect(await screen.findByRole('textbox', { name: /markdown editor/i })).toHaveValue('# Alpha\n\nLatest from agent.')
    expect(screen.getByRole('button', { name: /^save$/i })).toBeDisabled()
  })

  it('renders internal wiki and markdown note links as app navigation links', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)

    expect(screen.getByRole('link', { name: 'beta' }).getAttribute('href')).toContain('folder=ideas')
    expect(screen.getByRole('link', { name: 'Roadmap Doc' }).getAttribute('href')).toContain('folder=projects')
  })

  it('renders a token-backed page as read-only and preserves the token across navigation', () => {
    const browse = buildBrowseFixture()
    browse.note.body += '\n\n[Non-accessible link](#nabu-inaccessible-1)\n\n![diagram](diagram.png)'
    browse.note.rawMarkdown = browse.note.body
    browse.note.outgoingLinks.push({
      raw: '[Non-accessible link](#nabu-inaccessible-1)',
      kind: 'markdown',
      text: 'Non-accessible link',
      target: 'inaccessible',
      resolved: false,
      targetRelPath: null,
      targetSlug: null,
      inaccessible: true,
    })

    const { container } = render(
      <HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" shareToken="read-secret" />,
    )

    expect(screen.getByRole('status')).toHaveTextContent(/read-only shared space/i)
    expect(screen.queryByRole('button', { name: /edit note/i })).not.toBeInTheDocument()
    expect(screen.getByText('Non-accessible link')).toBeInTheDocument()
    expect(JSON.parse(screen.getAllByRole('link', { name: '#ai' })[0].getAttribute('data-search-value') ?? '{}')).toMatchObject({
      token: 'read-secret',
    })
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/api/vault/assets?path=ideas%2Fdiagram.png&token=read-secret')
    expect(screen.queryByRole('link', { name: 'settings' })).not.toBeInTheDocument()
  })

  it('does not fetch external images from a token-backed page', () => {
    const browse = buildBrowseFixture()
    browse.note.body += '\n\n![remote](https://example.com/remote.png)'
    browse.note.rawMarkdown = browse.note.body

    const { container } = render(
      <HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" shareToken="read-secret" />,
    )

    expect(screen.getByText('remote')).toBeInTheDocument()
    expect(container.querySelector('img[src="https://example.com/remote.png"]')).not.toBeInTheDocument()
  })

  it('keeps metadata and references behind the details button', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)

    const detailsButton = screen.getByRole('button', { name: /details/i })
    expect(detailsButton).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText(/metadata/i)).not.toBeInTheDocument()

    fireEvent.click(detailsButton)

    expect(detailsButton).toHaveAttribute('aria-expanded', 'true')
    const details = within(screen.getByRole('complementary', { name: 'note details' }))
    expect(details.getByText(/metadata/i)).toBeInTheDocument()
    expect(details.getByText('Claude')).toBeInTheDocument()
    expect(details.getByText('https://usedocsyde.com')).toBeInTheDocument()
    expect(details.getByText('draft')).toBeInTheDocument()
    expect(details.getByText('projects/roadmap.md')).toBeInTheDocument()
    expect(details.queryByText(/linked from/i)).not.toBeInTheDocument()
  })

  it('draws the note neighborhood under the note without opening details', () => {
    const browse = buildBrowseFixture()
    browse.noteNeighborhood.relatedNotes.push({
      relPath: 'ideas/gamma.md',
      slug: 'gamma',
      title: 'Gamma',
      connectionCount: 1,
      reasons: ['shared-folder'],
    })

    render(<HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" />)
    const map = within(screen.getByRole('region', { name: 'connections' }))

    const backlink = within(map.getByRole('list', { name: /linked from/ })).getByRole('link', { name: 'Roadmap' })
    expect(JSON.parse(backlink.getAttribute('data-search-value') ?? '{}')).toMatchObject({ folder: 'projects', note: 'roadmap' })

    const outgoing = within(map.getByRole('list', { name: /links to/ }))
    expect(outgoing.getByRole('link', { name: 'Beta' })).toBeInTheDocument()
    expect(outgoing.getByRole('link', { name: 'Roadmap' })).toBeInTheDocument()
    expect(outgoing.getByText('[[missing-note]]')).toBeInTheDocument()

    // Notes already on the map are not repeated as related.
    const related = within(map.getByRole('list', { name: /related/ }))
    expect(related.getByRole('link', { name: 'Gamma' })).toBeInTheDocument()
    expect(related.queryByRole('link', { name: 'Roadmap' })).not.toBeInTheDocument()
  })

  it('invites a first link when the note has no connections', () => {
    const browse = buildBrowseFixture()
    browse.note.backlinks = []
    browse.noteNeighborhood = {
      ...browse.noteNeighborhood,
      outgoing: [],
      backlinks: [],
      unresolvedOutgoing: [],
      relatedNotes: [],
    }

    render(<HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" />)

    expect(within(screen.getByRole('region', { name: 'connections' })).getByText(/nothing links here yet/i)).toBeInTheDocument()
  })

  it('marks agent authors apart from human authors', () => {
    const browse = buildBrowseFixture()
    browse.note.authors = ['Timi', 'Claude']

    render(<HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" />)
    const authors = within(screen.getByRole('list', { name: 'authors' })).getAllByRole('listitem')

    expect(authors).toHaveLength(2)
    expect(authors[0]).not.toHaveClass('is-agent')
    expect(authors[0]).toHaveTextContent('Timi')
    expect(authors[1]).toHaveClass('is-agent')
    expect(authors[1]).toHaveTextContent('Claude (agent)')
  })

  it('renders note tags as functional search links', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)

    const tagLink = screen.getAllByRole('link', { name: '#ai' })[0]
    expect(JSON.parse(tagLink.getAttribute('data-search-value') ?? '{}')).toMatchObject({
      folder: 'ideas',
      note: 'alpha',
      q: '',
      searchPath: 'ideas',
      searchTag: 'ai',
    })
  })

  it('renders search results when query is present', () => {
    render(
      <HomePage
        browse={buildBrowseFixture()}
        search={{
          query: 'agent memory',
          normalizedQuery: 'agent memory',
          exactPhrases: [],
          tokens: ['agent', 'memory'],
          path: 'ideas',
          tag: null,
          limit: 20,
          offset: 0,
          total: 1,
          hasMore: false,
          results: [
            {
              id: 'ideas/alpha.md',
              relPath: 'ideas/alpha.md',
              slug: 'alpha',
              title: 'Alpha',
              summary: null,
              tags: ['ai'],
              score: 140,
              reasons: ['title-exact', 'phrase'],
              snippet: '... agent memory ...',
            },
          ],
        }}
        searchPathInput="ideas"
        searchTagInput=""
      />,
    )

    expect(screen.getByRole('heading', { name: /search/i })).toBeInTheDocument()
    expect(screen.getAllByText('ideas/alpha.md').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('... agent memory ...')).toBeInTheDocument()
    expect(screen.getByText('title-exact, phrase')).toBeInTheDocument()
  })

  it('navigates search submissions without a document reload', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="ideas" searchTagInput="ai" />)

    fireEvent.change(screen.getByRole('textbox', { name: /search vault/i }), { target: { value: 'agent memory' } })
    const form = screen.getByRole('button', { name: 'search' }).closest('form')

    expect(form).not.toBeNull()
    fireEvent.submit(form as HTMLFormElement)

    expect(navigate).toHaveBeenCalledWith({
      to: '/',
      search: {
        folder: 'ideas',
        note: 'alpha',
        q: 'agent memory',
        searchPath: 'ideas',
        searchTag: 'ai',
      },
    })
  })

  it('shows a clear control to return to browse mode', () => {
    render(
      <HomePage
        browse={buildBrowseFixture()}
        search={{
          query: 'agent',
          normalizedQuery: 'agent',
          exactPhrases: [],
          tokens: ['agent'],
          path: '',
          tag: null,
          limit: 20,
          offset: 0,
          total: 0,
          hasMore: false,
          results: [],
        }}
        searchPathInput=""
        searchTagInput=""
      />,
    )

    expect(screen.getByRole('link', { name: /clear/i })).toBeInTheDocument()
    expect(screen.getByText(/no notes match/i)).toHaveTextContent('agent')
  })

  it('clears search state when navigating from search results to a note', () => {
    render(
      <HomePage
        browse={buildBrowseFixture()}
        search={{
          query: 'agent memory',
          normalizedQuery: 'agent memory',
          exactPhrases: [],
          tokens: ['agent', 'memory'],
          path: 'ideas',
          tag: null,
          limit: 20,
          offset: 0,
          total: 1,
          hasMore: false,
          results: [
            {
              id: 'ideas/alpha.md',
              relPath: 'ideas/alpha.md',
              slug: 'alpha',
              title: 'Alpha',
              summary: null,
              tags: ['ai'],
              score: 140,
              reasons: ['title-exact', 'phrase'],
              snippet: '... agent memory ...',
            },
          ],
        }}
        searchPathInput="ideas"
        searchTagInput=""
      />,
    )

    const resultLink = screen.getByRole('link', { name: 'Alpha' })
    expect(JSON.parse(resultLink.getAttribute('data-search-value') ?? '{}')).toMatchObject({
      folder: 'ideas',
      note: 'alpha',
      q: '',
      searchPath: '',
      searchTag: '',
    })
  })

  it('clears search state when selecting a folder from the tree', () => {
    render(
      <HomePage
        browse={buildBrowseFixture()}
        search={{
          query: 'agent',
          normalizedQuery: 'agent',
          exactPhrases: [],
          tokens: ['agent'],
          path: 'ideas',
          tag: null,
          limit: 20,
          offset: 0,
          total: 0,
          hasMore: false,
          results: [],
        }}
        searchPathInput="ideas"
        searchTagInput=""
      />,
    )

    const folderLink = within(screen.getByRole('navigation', { name: 'folders' })).getByRole('link', { name: /ideas/i })
    expect(JSON.parse(folderLink.getAttribute('data-search-value') ?? '{}')).toMatchObject({
      folder: 'ideas',
      note: '',
      q: '',
      searchPath: '',
      searchTag: '',
    })
  })

  it('shows an empty folder message when no notes are available', () => {
    render(
      <HomePage
        browse={{
          ...buildBrowseFixture(),
          folder: {
            path: 'ideas/empty',
            name: 'empty',
            folders: [],
            notes: [],
          },
          selectedNoteSlug: null,
          note: null,
          noteNeighborhood: null,
        }}
        search={null}
        searchPathInput=""
        searchTagInput=""
      />,
    )

    expect(screen.getByText('No notes in this folder yet.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /nothing to read here yet/i })).toBeInTheDocument()
    expect(screen.getByText('/ideas/empty')).toBeInTheDocument()
  })

  it('collapses folders outside the current path and expands them on demand', () => {
    const browse = buildBrowseFixture()
    browse.tree.children.push({
      path: 'projects',
      name: 'projects',
      directNoteCount: 0,
      noteCount: 1,
      children: [{ path: 'projects/nabu', name: 'nabu', directNoteCount: 1, noteCount: 1, children: [] }],
    } as never)

    render(<HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" />)
    const tree = within(screen.getByRole('navigation', { name: 'folders' }))

    expect(tree.getByRole('link', { name: /ideas/ })).toHaveAttribute('aria-current', 'page')
    expect(tree.queryByRole('link', { name: /nabu/ })).not.toBeInTheDocument()

    const toggle = tree.getByRole('button', { name: 'Expand projects' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)

    expect(tree.getByRole('link', { name: /nabu/ })).toBeInTheDocument()
    expect(tree.getByRole('button', { name: 'Collapse projects' })).toHaveAttribute('aria-expanded', 'true')
  })

  it('lists subfolders of the current folder above its notes', () => {
    const browse = buildBrowseFixture()
    browse.folder.folders = [{ path: 'ideas/ai', name: 'ai', directNoteCount: 2, noteCount: 3 }] as never

    render(<HomePage browse={browse} search={null} searchPathInput="" searchTagInput="" />)
    const notes = within(screen.getByRole('region', { name: 'notes' }))
    const folderLink = notes.getByRole('link', { name: /^ai/ })

    expect(JSON.parse(folderLink.getAttribute('data-search-value') ?? '{}')).toMatchObject({ folder: 'ideas/ai', note: '' })
    expect(notes.getByText('3 notes')).toBeInTheDocument()
  })

  it('marks the open note in the list', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)

    const notes = within(screen.getByRole('region', { name: 'notes' }))
    expect(notes.getByRole('link', { name: 'alpha' })).toHaveAttribute('aria-current', 'page')
  })

  it('switches the theme from the spine', () => {
    window.localStorage.removeItem('nabu-theme')
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)

    fireEvent.click(screen.getByRole('button', { name: /theme/i }))

    expect(document.documentElement.dataset.theme).toBe('graphite')
    expect(screen.getByRole('button', { name: /theme/i })).toHaveTextContent('graphite')
  })

  it('folds search filters away until one is in use', () => {
    const { unmount } = render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    expect(screen.getByText('filters').closest('details')).not.toHaveAttribute('open')
    unmount()

    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="ai" />)
    expect(screen.getByText('filters').closest('details')).toHaveAttribute('open')
  })

  it('opens the quick jump palette from the keyboard and from the spine', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    expect(screen.queryByRole('dialog', { name: 'quick jump' })).not.toBeInTheDocument()

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.getByRole('dialog', { name: 'quick jump' })).toBeInTheDocument()

    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'quick jump' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /open quick jump/i }))
    expect(screen.getByRole('dialog', { name: 'quick jump' })).toBeInTheDocument()
  })

  it('marks folders leased to agents in the tree, the spine and on the note', () => {
    render(
      <HomePage
        browse={buildBrowseFixture()}
        search={null}
        searchPathInput=""
        searchTagInput=""
        sharedSpaces={[
          { sharedSpaceId: 'space-1', rootPath: 'ideas', permissions: ['read', 'write'], sharedSpaceExpiresAt: '2027-01-05T12:00:00.000Z', revokedAt: null },
        ]}
      />,
    )

    const tree = within(screen.getByRole('navigation', { name: 'folders' }))
    expect(tree.getByRole('link', { name: /ideas.*shared with agents/i })).toBeInTheDocument()

    const agents = within(screen.getByRole('region', { name: 'agents' }))
    expect(JSON.parse(agents.getByRole('link', { name: 'ideas' }).getAttribute('data-search-value') ?? '{}')).toMatchObject({ folder: 'ideas' })
    expect(agents.getByText(/read, write/)).toHaveTextContent('until Jan 5, 2027')
    expect(agents.getByRole('link', { name: 'connect an agent' })).toHaveAttribute('href', '/settings/agents')

    expect(screen.getByText(/agents can read and write here/i)).toBeInTheDocument()
  })

  it('says so when nothing is shared, and hides the agents section on a read-only share', () => {
    const { unmount } = render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    expect(within(screen.getByRole('region', { name: 'agents' })).getByText(/no folder is shared with an agent yet/i)).toBeInTheDocument()
    unmount()

    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" shareToken="read-secret" />)
    expect(screen.queryByRole('region', { name: 'agents' })).not.toBeInTheDocument()
  })

  it('refreshes the open note when it changes on disk', async () => {
    vi.useFakeTimers()
    vi.mocked(fetch).mockImplementation(() => Promise.resolve(noteOnDisk('written-by-agent-hash')))

    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    expect(screen.queryByText(/changed on disk/i)).not.toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })

    expect(fetch).toHaveBeenCalledWith('/api/vault/notes/by-path?path=ideas%2Falpha.md')
    expect(invalidate).toHaveBeenCalledTimes(1)
    expect(screen.getByText(/changed on disk/i)).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(invalidate).toHaveBeenCalledTimes(1)
  })

  it('leaves the note alone while the copy on disk is unchanged', async () => {
    vi.useFakeTimers()
    vi.mocked(fetch).mockImplementation(() => Promise.resolve(noteOnDisk('alpha-raw-hash')))

    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })

    expect(invalidate).not.toHaveBeenCalled()
    expect(screen.queryByText(/changed on disk/i)).not.toBeInTheDocument()
  })

  it('warns the editor early instead of replacing a draft when the note changes underneath it', async () => {
    vi.useFakeTimers()
    vi.mocked(fetch).mockImplementation(() => Promise.resolve(noteOnDisk('written-by-agent-hash')))

    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    fireEvent.click(screen.getByRole('button', { name: /edit note/i }))
    fireEvent.change(screen.getByRole('textbox', { name: /markdown editor/i }), { target: { value: '# Alpha\n\nMy draft.' } })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })

    expect(invalidate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/changed on disk while you were editing/i)
    expect(screen.getByRole('textbox', { name: /markdown editor/i })).toHaveValue('# Alpha\n\nMy draft.')
  })

  it('offers a pane switcher for small screens that follows navigation', () => {
    const { container } = render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="" />)
    const shell = container.querySelector('.vault-shell')
    const panes = within(screen.getByRole('navigation', { name: 'panes' }))

    expect(shell).toHaveAttribute('data-pane', 'reader')
    expect(panes.getByRole('button', { name: 'reading' })).toHaveAttribute('aria-current', 'true')

    fireEvent.click(panes.getByRole('button', { name: 'folders' }))
    expect(shell).toHaveAttribute('data-pane', 'tree')

    fireEvent.click(within(screen.getByRole('navigation', { name: 'folders' })).getByRole('link', { name: /ideas/ }))
    expect(shell).toHaveAttribute('data-pane', 'list')

    fireEvent.click(within(screen.getByRole('region', { name: 'notes' })).getByRole('link', { name: 'alpha' }))
    expect(shell).toHaveAttribute('data-pane', 'reader')

    fireEvent.click(panes.getByRole('button', { name: 'jump' }))
    expect(screen.getByRole('dialog', { name: 'quick jump' })).toBeInTheDocument()
  })

  it('starts small screens on the list when there is no note to read', () => {
    const { container } = render(
      <HomePage
        browse={{ ...buildBrowseFixture(), folder: { path: 'ideas/empty', name: 'empty', folders: [], notes: [] }, selectedNoteSlug: null, note: null, noteNeighborhood: null }}
        search={null}
        searchPathInput=""
        searchTagInput=""
      />,
    )

    expect(container.querySelector('.vault-shell')).toHaveAttribute('data-pane', 'list')
  })

  it('renders an optional tag filter input', () => {
    render(<HomePage browse={buildBrowseFixture()} search={null} searchPathInput="" searchTagInput="ai" />)

    expect(screen.getByLabelText(/tag filter/i)).toHaveValue('ai')
  })
})
