import { Link, useBlocker, useNavigate, useRouter } from '@tanstack/react-router'
import type { FormEvent, ReactNode } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { isAgentAuthor } from '../components/authors'
import { CommandPalette } from '../components/command-palette'
import { NoteConnections } from '../components/note-connections'
import { applyTheme, nextTheme, readTheme, type ThemeName } from '../components/theme'
import { useNoteWatch } from '../components/use-note-watch'
import { folderSearch, getParentFolderPath, noteSearch, withShareToken } from '../components/vault-links'
import type { SharedSpaceDetails } from '../lib/shared-spaces/types'
import type { VaultNoteLink } from '../lib/vault/parse-note'
import type { VaultBrowseData, VaultFolderTreeNode, VaultSearchResponse } from '../lib/vault/service'

function buildNoteHref(relPath: string, slug: string, shareToken = ''): string {
  const params = new URLSearchParams({
    folder: getParentFolderPath(relPath),
    note: slug,
  })
  if (shareToken) {
    params.set('token', shareToken)
  }

  return `/?${params.toString()}`
}

function getResolvedLinkLabel(link: VaultNoteLink): string {
  if (link.text) {
    return link.text
  }

  const target = link.target.split('/').pop() ?? link.target
  return target.replace(/\.md$/i, '')
}

const UNRESOLVED_LINK_HREF = '#nabu-unresolved'

function stripLeadingHeading(body: string, title: string): string {
  // Notes with frontmatter arrive with blank lines before the first heading.
  const match = body.trimStart().match(/^#\s+(.+?)\n+(.*)$/s)
  if (!match) {
    return body
  }

  const heading = match[1].trim().toLowerCase()
  if (heading !== title.trim().toLowerCase()) {
    return body
  }

  return match[2].trimStart()
}

function rewriteWikiEmbeds(body: string): string {
  return body.replace(/!\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target: string, alt: string | undefined) => {
    const label = (alt ?? target).trim()
    return `![${label}](<${target.trim()}>)`
  })
}

function toRenderedMarkdown(body: string, outgoingLinks: VaultNoteLink[], title: string, shareToken = ''): string {
  let nextBody = rewriteWikiEmbeds(stripLeadingHeading(body, title))

  for (const link of outgoingLinks) {
    if (link.inaccessible) {
      continue
    }

    if (!link.resolved || !link.targetRelPath || !link.targetSlug) {
      if (link.kind === 'wiki') {
        nextBody = nextBody.split(link.raw).join(`[${link.text ?? link.target}](${UNRESOLVED_LINK_HREF})`)
      }
      continue
    }

    const replacement = `[${getResolvedLinkLabel(link)}](${buildNoteHref(link.targetRelPath, link.targetSlug, shareToken)})`
    nextBody = nextBody.split(link.raw).join(replacement)
  }

  return nextBody
}

function resolveRelativeVaultPath(noteRelPath: string, target: string): string | null {
  const trimmed = target.trim()
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return null
  }

  const pathOnly = (trimmed.split('#')[0] ?? trimmed).split('?')[0] ?? trimmed
  const sourceParts = noteRelPath.split('/').filter(Boolean).slice(0, -1)
  const targetParts = (pathOnly.startsWith('/') ? pathOnly.slice(1) : [...sourceParts, pathOnly].join('/')).split('/')
  const normalized: string[] = []

  for (const segment of targetParts) {
    if (!segment || segment === '.') {
      continue
    }
    if (segment === '..') {
      if (normalized.length === 0) {
        return null
      }
      normalized.pop()
      continue
    }
    normalized.push(segment)
  }

  return normalized.length > 0 ? normalized.join('/') : null
}

function buildAssetHref(noteRelPath: string, target: string, shareToken = ''): string | null {
  const relPath = resolveRelativeVaultPath(noteRelPath, target)
  if (!relPath) {
    return null
  }

  const params = new URLSearchParams({ path: relPath })
  if (shareToken) {
    params.set('token', shareToken)
  }
  return `/api/vault/assets?${params.toString()}`
}

function formatDate(value: string | null): string | null {
  if (!value) {
    return null
  }

  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed)
}

const DAY_MS = 86_400_000

// Recent notes read as "today" / "3d ago" so fresh writes stand out in the list.
function formatRecency(value: string | null, now = Date.now()): string {
  const parsed = value ? new Date(value).getTime() : Number.NaN
  if (Number.isNaN(parsed)) {
    return formatDate(value) ?? 'undated'
  }

  const days = Math.floor((now - parsed) / DAY_MS)
  if (days < 0 || days >= 7) {
    return formatDate(value) ?? 'undated'
  }

  return days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days}d ago`
}

function estimateReadTime(text: string): string {
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length
  const minutes = Math.max(1, Math.round(wordCount / 200))
  return `${minutes} min`
}

type EditorSaveState = 'idle' | 'saving' | 'saved' | 'error' | 'conflict'

function editorStatusLabel(state: EditorSaveState, dirty: boolean): string {
  if (state === 'saving') {
    return 'saving…'
  }

  if (state === 'saved') {
    return 'saved'
  }

  if (state === 'conflict') {
    return 'conflict'
  }

  if (state === 'error') {
    return 'save failed'
  }

  return dirty ? 'unsaved' : 'saved'
}

function buildTagSearchState(folderPath: string, selectedNoteSlug: string | null, tag: string, shareToken = '') {
  return withShareToken({
    folder: folderPath,
    note: selectedNoteSlug ?? '',
    q: '',
    searchPath: folderPath,
    searchTag: tag,
  }, shareToken)
}

function renderTagChip(tag: string, browse: VaultBrowseData, activeTag: string, key: string, shareToken = '') {
  const isActive = activeTag === tag

  return (
    <Link
      key={key}
      to="/"
      search={() => buildTagSearchState(browse.folder.path, browse.selectedNoteSlug, tag, shareToken)}
      className={isActive ? 'tag-chip is-active' : 'tag-chip'}
    >
      #{tag}
    </Link>
  )
}

function buildMetadataRows(browse: VaultBrowseData) {
  const note = browse.note
  if (!note) {
    return [] as Array<{ key: string; label: string; value: string }>
  }

  const rows = [
    { key: 'path', label: 'path', value: note.relPath },
    { key: 'slug', label: 'slug', value: note.slug },
  ]

  if (note.authors.length > 0) {
    rows.push({ key: 'authors', label: 'authors', value: note.authors.join(', ') })
  }

  if (note.source) {
    rows.push({ key: 'source', label: 'source', value: note.source })
  }

  if (note.createdAt) {
    rows.push({ key: 'createdAt', label: 'created', value: formatDate(note.createdAt) ?? note.createdAt })
  }

  if (note.updatedAt) {
    rows.push({ key: 'updatedAt', label: 'updated', value: formatDate(note.updatedAt) ?? note.updatedAt })
  }

  const hiddenKeys = new Set(['title', 'slug', 'authors', 'author', 'source', 'createdAt', 'updatedAt', 'summary', 'references', 'tags'])

  for (const [frontmatterKey, frontmatterValue] of Object.entries(note.frontmatter)) {
    if (hiddenKeys.has(frontmatterKey)) {
      continue
    }

    rows.push({
      key: `frontmatter-${frontmatterKey}`,
      label: frontmatterKey,
      value: Array.isArray(frontmatterValue) ? frontmatterValue.join(', ') : String(frontmatterValue),
    })
  }

  return rows
}

function folderLabel(folderPath: string): string {
  return folderPath || 'vault'
}

function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

// Folder crumbs above the tree root (a shared space) are not navigable.
function breadcrumbFolders(relPath: string, treeRootPath: string) {
  const parts = relPath.split('/').filter(Boolean).slice(0, -1)
  const crumbs = [{ name: 'vault', path: '', linked: treeRootPath === '' }]

  parts.forEach((name, index) => {
    const path = parts.slice(0, index + 1).join('/')
    crumbs.push({ name, path, linked: treeRootPath === '' || path === treeRootPath || path.startsWith(`${treeRootPath}/`) })
  })

  return crumbs
}

function DetailsDrawer({ browse }: { browse: VaultBrowseData }) {
  if (!browse.note) {
    return null
  }

  return (
    <aside id="note-details" className="details-drawer" aria-label="note details">
      <section className="drawer-section">
        <p className="section-label">metadata</p>
        <dl className="metadata-grid">
          {buildMetadataRows(browse).map((row) => (
            <div key={row.key} className="metadata-row">
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="drawer-section">
        <p className="section-label">references</p>
        {browse.note.references.length > 0 ? (
          <ul className="drawer-list">
            {browse.note.references.map((reference) => (
              <li key={reference}>
                <code>{reference}</code>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-hint">No references in this note's frontmatter.</p>
        )}
      </section>
    </aside>
  )
}

const NO_SHARED_SPACES: SharedSpaceDetails[] = []

export function HomePage({
  browse,
  search,
  searchPathInput,
  searchTagInput,
  shareToken = '',
  sharedSpaces = NO_SHARED_SPACES,
}: {
  browse: VaultBrowseData
  search: VaultSearchResponse | null
  searchPathInput: string
  searchTagInput: string
  shareToken?: string
  sharedSpaces?: SharedSpaceDetails[]
}) {
  const folderTitle = folderLabel(browse.folder.path)
  const searchActive = search?.normalizedQuery ? true : false
  const readOnly = Boolean(shareToken)
  const router = useRouter()
  const navigate = useNavigate()
  const [detailsOpenFor, setDetailsOpenFor] = useState<string | null>(null)
  const [copiedFor, setCopiedFor] = useState<string | null>(null)
  const [treeOverrides, setTreeOverrides] = useState<Record<string, boolean>>({})
  const [filtersOpen, setFiltersOpen] = useState(Boolean(searchPathInput || searchTagInput))
  const [theme, setTheme] = useState<ThemeName>(readTheme)
  const [paletteOpen, setPaletteOpen] = useState(false)
  // Small screens show one pane at a time; this is which one.
  const [pane, setPane] = useState<'tree' | 'list' | 'reader'>(browse.note ? 'reader' : 'list')
  const [changedOnDisk, setChangedOnDisk] = useState<{ relPath: string; at: string; whileEditing: boolean } | null>(null)
  const [jumpHint] = useState(() => (typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'ctrl K'))
  const [editingNotePath, setEditingNotePath] = useState<string | null>(null)
  const [editorValue, setEditorValue] = useState('')
  const [editorBaseValue, setEditorBaseValue] = useState('')
  const [editorRevision, setEditorRevision] = useState('')
  const [editorSaveState, setEditorSaveState] = useState<EditorSaveState>('idle')
  const [editorError, setEditorError] = useState<string | null>(null)
  const editorRef = useRef<HTMLTextAreaElement | null>(null)

  const editing = !readOnly && browse.note ? editingNotePath === browse.note.relPath : false
  const editorDirty = editing ? editorValue !== editorBaseValue : false

  const exitEditing = useCallback(() => {
    if (editorDirty && !window.confirm('Discard unsaved changes?')) {
      return
    }

    setEditingNotePath(null)
    setEditorValue('')
    setEditorBaseValue('')
    setEditorRevision('')
    setEditorSaveState('idle')
    setEditorError(null)
  }, [editorDirty])

  const saveEditor = useCallback(async () => {
    const note = browse.note
    if (!note || !editing || editorSaveState === 'saving' || !editorDirty) {
      return
    }

    setEditorSaveState('saving')
    setEditorError(null)

    try {
      const response = await fetch('/api/vault/notes/by-path', {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          path: note.relPath,
          rawMarkdown: editorValue,
          expectedRawContentHash: editorRevision,
        }),
      })
      const payload = (await response.json().catch(() => null)) as { error?: string } | null

      if (!response.ok) {
        const conflict = response.status === 409
        setEditorSaveState(conflict ? 'conflict' : 'error')
        setEditorError(payload?.error ?? 'Unable to save note')
        return
      }

      setEditorBaseValue(editorValue)
      setEditorSaveState('saved')
      setChangedOnDisk(null)
      await router.invalidate()
      setEditingNotePath(null)
      setEditorValue('')
      setEditorBaseValue('')
      setEditorRevision('')
    } catch {
      setEditorSaveState('error')
      setEditorError('Unable to save note')
    }
  }, [browse.note, editorDirty, editorRevision, editorSaveState, editorValue, editing, router])

  useBlocker({
    shouldBlockFn: () => !window.confirm('Discard unsaved changes?'),
    enableBeforeUnload: false,
    disabled: !editorDirty,
  })

  const reloadLatestNote = useCallback(async () => {
    const note = browse.note
    if (!note) {
      return
    }

    try {
      const response = await fetch(`/api/vault/notes/by-path?path=${encodeURIComponent(note.relPath)}`)
      const payload = (await response.json().catch(() => null)) as { note?: { rawMarkdown: string; rawContentHash: string }; error?: string } | null

      if (!response.ok || !payload?.note) {
        setEditorSaveState('error')
        setEditorError(payload?.error ?? 'Unable to reload note')
        return
      }

      setEditorValue(payload.note.rawMarkdown)
      setEditorBaseValue(payload.note.rawMarkdown)
      setEditorRevision(payload.note.rawContentHash)
      setEditorSaveState('idle')
      setEditorError(null)
      setChangedOnDisk(null)
    } catch {
      setEditorSaveState('error')
      setEditorError('Unable to reload note')
    }
  }, [browse.note])

  function enterEditing() {
    if (!browse.note) {
      return
    }

    setChangedOnDisk(null)
    setEditingNotePath(browse.note.relPath)
    setEditorValue(browse.note.rawMarkdown)
    setEditorBaseValue(browse.note.rawMarkdown)
    setEditorRevision(browse.note.rawContentHash)
    setEditorSaveState('idle')
    setEditorError(null)
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const formData = new FormData(event.currentTarget)
    const getValue = (name: string) => {
      const value = formData.get(name)
      return typeof value === 'string' ? value : ''
    }

    void navigate({
      to: '/',
        search: {
          folder: getValue('folder'),
          note: getValue('note'),
          q: getValue('q'),
          searchPath: getValue('searchPath'),
          searchTag: getValue('searchTag'),
          ...(shareToken ? { token: shareToken } : {}),
        },
    })
  }

  useEffect(() => {
    function handleKeydown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
      }
    }

    window.addEventListener('keydown', handleKeydown)
    return () => window.removeEventListener('keydown', handleKeydown)
  }, [])

  useEffect(() => {
    if (editing) {
      editorRef.current?.focus()
    }
  }, [editing])

  useEffect(() => {
    if (!editorDirty) {
      return
    }

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [editorDirty])

  useEffect(() => {
    function handleEditorKeydown(event: KeyboardEvent) {
      if (!editing) {
        return
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void saveEditor()
        return
      }

      if (event.key === 'Escape') {
        event.preventDefault()
        exitEditing()
      }
    }

    window.addEventListener('keydown', handleEditorKeydown)
    return () => window.removeEventListener('keydown', handleEditorKeydown)
  }, [editing, exitEditing, saveEditor])

  const renderedMarkdown = useMemo(() => {
    if (!browse.note) {
      return ''
    }

    return toRenderedMarkdown(browse.note.body, browse.note.outgoingLinks, browse.note.title, shareToken)
  }, [browse.note, shareToken])

  const markdownComponents = useMemo<Components>(() => ({
    a: ({ node, children, href, ...props }) => {
      void node
      if (href?.startsWith('#nabu-inaccessible')) {
        return <span className="inaccessible-link">Non-accessible link</span>
      }

      if (href === UNRESOLVED_LINK_HREF) {
        return <span className="unresolved-link" title="No note with this name yet">{children}</span>
      }

      return <a {...props} href={href}>{children}</a>
    },
    img: ({ node, alt, src, ...props }) => {
      void node
      const assetHref = src ? buildAssetHref(browse.note?.relPath ?? '', src, shareToken) : null
      if (shareToken && src && !assetHref) {
        return <span className="inaccessible-link">{alt || 'Non-accessible image'}</span>
      }

      return <img {...props} src={assetHref ?? src} alt={alt ?? ''} loading="lazy" />
    },
  }), [browse.note?.relPath, shareToken])

  const activeTag = search?.tag ?? searchTagInput
  const detailsOpen = browse.note ? detailsOpenFor === browse.note.relPath : false
  const noteDate = formatDate(browse.note?.updatedAt ?? browse.note?.createdAt ?? null)
  const noteReadTime = browse.note ? estimateReadTime(browse.note.body) : null

  const note = browse.note
  const sharedRoots = new Set(sharedSpaces.map((space) => space.rootPath))
  const noteSpace = note ? sharedSpaces.find((space) => note.relPath.startsWith(`${space.rootPath}/`)) : undefined
  const diskChange = changedOnDisk && changedOnDisk.relPath === note?.relPath ? changedOnDisk : null

  useNoteWatch({
    relPath: note?.relPath ?? null,
    hash: note?.rawContentHash ?? null,
    shareToken,
    onChange: () => {
      if (!note) {
        return
      }

      const at = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date())
      setChangedOnDisk({ relPath: note.relPath, at, whileEditing: editing })
      if (!editing) {
        void router.invalidate()
      }
    },
  })

  const subfolders = searchActive ? [] : browse.folder.folders
  const activeFilters = [search?.path ? `in ${search.path}` : null, search?.tag ? `#${search.tag}` : null].filter(Boolean)

  function isFolderExpanded(folderPath: string, depth: number): boolean {
    return treeOverrides[folderPath] ?? (depth === 0 || browse.folder.path === folderPath || browse.folder.path.startsWith(`${folderPath}/`))
  }

  const toggleTheme = useCallback(() => {
    setTheme((current) => {
      const next = nextTheme(current)
      applyTheme(next)
      return next
    })
  }, [])
  const closePalette = useCallback(() => setPaletteOpen(false), [])

  function copyNotePath(relPath: string) {
    void navigator.clipboard?.writeText(relPath)
    setCopiedFor(relPath)
    window.setTimeout(() => setCopiedFor((current) => (current === relPath ? null : current)), 1600)
  }

  function renderTreeNode(node: VaultFolderTreeNode, depth = 0): ReactNode {
    const label = node.path === '' ? 'vault' : node.name
    const isActive = node.path === browse.folder.path
    const hasChildren = node.children.length > 0
    const expanded = hasChildren && isFolderExpanded(node.path, depth)

    return (
      <li key={node.path || 'root'}>
        <div className={isActive ? 'tree-row is-active' : 'tree-row'} style={{ paddingLeft: `${4 + depth * 14}px` }}>
          {hasChildren ? (
            <button
              type="button"
              className="tree-toggle"
              aria-expanded={expanded}
              aria-label={`${expanded ? 'Collapse' : 'Expand'} ${label}`}
              onClick={() => setTreeOverrides((current) => ({ ...current, [node.path]: !expanded }))}
            >
              <span className="tree-caret" aria-hidden="true" />
            </button>
          ) : (
            <span className="tree-toggle" aria-hidden="true" />
          )}
          <Link to="/" search={() => folderSearch(node.path, shareToken)} className="tree-link" aria-current={isActive ? 'page' : undefined} onClick={() => setPane('list')}>
            <span className="tree-name">{label}</span>
            {sharedRoots.has(node.path) ? (
              <span className="wedge-mark" title="shared with agents">
                <span className="sr-only">shared with agents</span>
              </span>
            ) : null}
            <span className="tree-count">{node.noteCount}</span>
          </Link>
        </div>
        {expanded ? <ul className="tree-children">{node.children.map((child) => renderTreeNode(child, depth + 1))}</ul> : null}
      </li>
    )
  }

  return (
    <div className="vault-shell" data-pane={pane}>
      <a
        href="#reader"
        className="skip-link"
        onClick={(event) => {
          // On phones the reader pane is hidden until selected, and a hidden target cannot take focus.
          event.preventDefault()
          flushSync(() => setPane('reader'))
          document.getElementById('reader')?.focus()
        }}
      >
        skip to note
      </a>

      <aside className="vault-pane vault-spine" aria-label="vault">
        <header className="spine-header">
          <div className="wordmark" aria-label="𒀭 nabu">
            <span className="wedge">𒀭</span>
            <span className="wordmark-text">nabu</span>
          </div>
        </header>

        {readOnly ? (
          <div className="shared-read-only-banner" role="status">
            read-only shared space
          </div>
        ) : null}

        <form method="get" action="/" className="spine-search" role="search" onSubmit={handleSearchSubmit}>
          <label htmlFor="vault-search-input" className="sr-only">
            search vault
          </label>
          <div className="search-input-wrap">
            <span className="search-prefix" aria-hidden="true">⌕</span>
            <input
              id="vault-search-input"
              name="q"
              defaultValue={search?.query ?? ''}
              placeholder="search vault"
              className="search-input"
            />
            <button type="button" className="kbd-hint" aria-label="Open quick jump" title="Jump to a note, folder or action" onClick={() => setPaletteOpen(true)} suppressHydrationWarning>
              {jumpHint}
            </button>
          </div>

          <details className="search-filters" open={filtersOpen} onToggle={(event) => setFiltersOpen(event.currentTarget.open)}>
            <summary>filters</summary>
            <div className="filter-field">
              <label htmlFor="vault-search-path">scope path</label>
              <input id="vault-search-path" name="searchPath" defaultValue={searchPathInput} placeholder={browse.folder.path || 'whole vault'} />
            </div>
            <div className="filter-field">
              <label htmlFor="vault-search-tag">tag filter</label>
              <input id="vault-search-tag" name="searchTag" defaultValue={searchTagInput} placeholder="ai" />
            </div>
            <button type="submit" className="ui-button">
              search
            </button>
          </details>

          <input type="hidden" name="folder" value={browse.folder.path} />
          <input type="hidden" name="note" value={browse.selectedNoteSlug ?? ''} />
          {shareToken ? <input type="hidden" name="token" value={shareToken} /> : null}
        </form>

        <nav className="spine-section" aria-label="folders">
          <p className="section-label">folders</p>
          <ul className="tree-list">{renderTreeNode(browse.tree)}</ul>
        </nav>

        {!readOnly ? (
          <section className="spine-section spine-agents" aria-label="agents">
            <p className="section-label">agents</p>
            {sharedSpaces.length > 0 ? (
              <ul className="shared-list">
                {sharedSpaces.map((space) => (
                  <li key={space.sharedSpaceId}>
                    <Link to="/" className="shared-root" search={() => folderSearch(space.rootPath, shareToken)} onClick={() => setPane('list')}>
                      <span className="wedge-mark" aria-hidden="true" />
                      {space.rootPath}
                    </Link>
                    <span className="meta-inline">
                      {space.permissions.join(', ')} · until {formatDate(space.sharedSpaceExpiresAt)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-hint">No folder is shared with an agent yet.</p>
            )}
            <Link to="/settings/agents" className="spine-link">connect an agent</Link>
          </section>
        ) : null}

        <footer className="spine-footer">
          {!readOnly ? <Link to="/settings/agents" className="spine-link">settings</Link> : null}
          <button type="button" className="spine-link" aria-label={`Switch theme, current theme ${theme}`} onClick={toggleTheme} suppressHydrationWarning>
            {theme}
          </button>
          <a href="/logout" className="spine-link">
            {readOnly ? 'read-only share' : 'logout'}
          </a>
        </footer>
      </aside>

      <section className="vault-pane vault-notes-column" aria-label="notes">
        <header className="notes-header">
          <h2>{searchActive ? 'search' : folderTitle}</h2>
          <p className="notes-count">
            {searchActive && search ? pluralize(search.total, 'result') : pluralize(browse.folder.notes.length, 'note')}
          </p>
          {searchActive && search ? (
            <p className="search-summary">
              <span className="search-summary-query">“{search.query}”</span>
              {activeFilters.map((filter) => <span key={filter}>{filter}</span>)}
              <Link to="/" className="text-button" search={() => noteSearch(note?.relPath ?? browse.folder.path, browse.selectedNoteSlug ?? '', shareToken)}>
                clear
              </Link>
            </p>
          ) : null}
        </header>

        {subfolders.length > 0 ? (
          <ul className="note-list folder-list">
            {subfolders.map((folder) => (
              <li key={folder.path} className="folder-card">
                <Link to="/" className="folder-card-name" search={() => folderSearch(folder.path, shareToken)} onClick={() => setPane('list')}>
                  {folder.name}
                  <span aria-hidden="true">/</span>
                </Link>
                <span className="folder-card-count">{pluralize(folder.noteCount, 'note')}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {searchActive && search ? (
          search.results.length > 0 ? (
            <ul className="note-list search-results">
              {search.results.map((result) => (
                <li key={result.id} className="note-card search-card">
                  <Link to="/" className="note-card-title" search={() => noteSearch(result.relPath, result.slug, shareToken)} onClick={() => setPane('reader')}>
                    {result.title}
                  </Link>
                  <p className="note-card-meta">{result.relPath}</p>
                  <p className="note-card-summary">{result.snippet}</p>
                  <div className="tag-row">
                    {result.tags.map((tag) => renderTagChip(tag, browse, activeTag, `${result.id}:${tag}`, shareToken))}
                  </div>
                  <p className="note-card-meta">{result.reasons.join(', ')}</p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="pane-empty">
              <p className="empty-copy">No notes match “{search.query}”.</p>
              <p className="empty-hint">
                {activeFilters.length > 0 ? `Filters are on (${activeFilters.join(', ')}). Clear them to search the whole vault.` : 'Search looks at titles, tags, summaries and body text. Try fewer or different words.'}
              </p>
            </div>
          )
        ) : browse.folder.notes.length > 0 ? (
          <ul className="note-list">
            {browse.folder.notes.map((listed) => {
              const isOpen = listed.slug === browse.selectedNoteSlug
              return (
                <li key={listed.id} className={isOpen ? 'note-card is-active' : 'note-card'}>
                  <Link
                    to="/"
                    className="note-card-title"
                    aria-current={isOpen ? 'page' : undefined}
                    onClick={() => setPane('reader')}
                    search={() => noteSearch(listed.relPath, listed.slug, shareToken)}
                  >
                    {listed.title}
                  </Link>
                  <p className="note-card-meta" suppressHydrationWarning>
                    {formatRecency(listed.updatedAt ?? listed.createdAt)}
                  </p>
                  {listed.summary ? <p className="note-card-summary">{listed.summary}</p> : null}
                  {listed.tags.length > 0 ? (
                    <div className="tag-row">
                      {listed.tags.map((tag) => renderTagChip(tag, browse, activeTag, `${listed.id}:${tag}`, shareToken))}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        ) : subfolders.length === 0 ? (
          <div className="pane-empty">
            <p className="empty-copy">No notes in this folder yet.</p>
          </div>
        ) : null}
      </section>

      <article className="vault-pane vault-reader" id="reader" tabIndex={-1} aria-label={note ? note.title : 'no note open'}>
        {note ? (
          <>
            <header className="reader-topbar">
              <nav aria-label="breadcrumbs" className="breadcrumbs">
                {breadcrumbFolders(note.relPath, browse.tree.path).map((crumb) => (
                  <span key={crumb.path || 'vault'} className="breadcrumb">
                    {crumb.linked ? (
                      <Link to="/" search={() => folderSearch(crumb.path, shareToken)} onClick={() => setPane('list')}>{crumb.name}</Link>
                    ) : (
                      crumb.name
                    )}
                    <span className="breadcrumb-sep" aria-hidden="true">/</span>
                  </span>
                ))}
                <span className="breadcrumb-leaf" aria-current="page">{note.relPath.split('/').pop()}</span>
              </nav>
              <div className="reader-tools">
                <span className="live-status" aria-live="polite">
                  {diskChange && !diskChange.whileEditing ? `changed on disk, refreshed ${diskChange.at}` : ''}
                </span>
                <button type="button" className="tool-button" aria-label="Copy note path" title={note.relPath} onClick={() => copyNotePath(note.relPath)}>
                  {copiedFor === note.relPath ? 'copied' : 'copy path'}
                </button>
                {!editing && !readOnly ? (
                  <button type="button" className="tool-button" aria-label="Edit note" onClick={enterEditing}>
                    edit
                  </button>
                ) : null}
                <button
                  type="button"
                  className={detailsOpen ? 'tool-button is-active' : 'tool-button'}
                  aria-expanded={detailsOpen}
                  aria-controls="note-details"
                  onClick={() => setDetailsOpenFor((current) => (current === note.relPath ? null : note.relPath))}
                >
                  details
                </button>
              </div>
            </header>

            <div className={detailsOpen && !editing ? 'reader-layout has-details' : 'reader-layout'}>
              <div className="reader-article" key={note.relPath}>
                <header className="reader-header">
                  <h1>{note.title}</h1>
                  <div className="reader-meta">
                    {note.authors.length > 0 ? (
                      <ul className="author-list" aria-label="authors">
                        {note.authors.map((author) => {
                          const agent = isAgentAuthor(author)
                          return (
                            <li key={author} className={agent ? 'author-chip is-agent' : 'author-chip'}>
                              {author}
                              {agent ? <span className="sr-only"> (agent)</span> : null}
                            </li>
                          )
                        })}
                      </ul>
                    ) : null}
                    {noteDate ? <span>{noteDate}</span> : null}
                    <span>{noteReadTime} read</span>
                    {noteSpace ? (
                      <span className="shared-badge">
                        <span className="wedge-mark" aria-hidden="true" />
                        agents can {noteSpace.permissions.includes('write') ? 'read and write' : 'read'} here
                      </span>
                    ) : null}
                  </div>
                  {note.tags.length > 0 ? (
                    <div className="tag-row">
                      {note.tags.map((tag) => renderTagChip(tag, browse, activeTag, `reader:${tag}`, shareToken))}
                    </div>
                  ) : null}
                  {note.summary ? <div className="tldr-card">{note.summary}</div> : null}
                </header>

                {editing ? (
                  <section className="note-editor" aria-label="Markdown editor">
                    <div className="editor-toolbar">
                      <span className="editor-mode-label">source</span>
                      <span className={editorSaveState === 'conflict' || editorSaveState === 'error' ? 'editor-status is-error' : 'editor-status'} aria-live="polite">
                        {editorStatusLabel(editorSaveState, editorDirty)}
                      </span>
                      <button type="button" className="text-button" onClick={exitEditing}>
                        cancel
                      </button>
                      <button type="button" className="ui-button" onClick={() => void saveEditor()} disabled={editorSaveState === 'saving' || !editorDirty}>
                        save
                      </button>
                    </div>
                    {diskChange?.whileEditing && editorSaveState !== 'conflict' ? (
                      <div className="editor-error" role="alert">
                        <p>This note changed on disk while you were editing. Saving will be refused until you reload, so copy your draft first if you want to keep it.</p>
                        <button type="button" className="text-button" onClick={() => void reloadLatestNote()}>
                          reload latest
                        </button>
                      </div>
                    ) : null}
                    <label htmlFor="note-markdown-editor" className="sr-only">
                      Markdown editor
                    </label>
                    <textarea
                      ref={editorRef}
                      id="note-markdown-editor"
                      className="markdown-editor"
                      value={editorValue}
                      onChange={(event) => {
                        setEditorValue(event.target.value)
                        if (editorSaveState !== 'saving') {
                          setEditorSaveState('idle')
                          setEditorError(null)
                        }
                      }}
                      spellCheck={false}
                    />
                    {editorError ? (
                      <div className="editor-error" role="alert">
                        <p>{editorError}</p>
                        {editorSaveState === 'conflict' ? (
                          <button type="button" className="text-button" onClick={() => void reloadLatestNote()}>
                            reload latest
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </section>
                ) : (
                  <div className="note-markdown">
                    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>{renderedMarkdown}</ReactMarkdown>
                  </div>
                )}

                {!editing ? (
                  <NoteConnections title={note.title} neighborhood={browse.noteNeighborhood} fallbackBacklinks={note.backlinks} shareToken={shareToken} />
                ) : null}
              </div>

              {detailsOpen && !editing ? <DetailsDrawer browse={browse} /> : null}
            </div>
          </>
        ) : (
          <div className="reader-empty">
            <h2>Nothing to read here yet</h2>
            <p className="empty-copy">
              Notes are Markdown files on disk. Add one under <code>/{browse.folder.path}</code>, or ask a connected agent to write it, and it shows up here.
            </p>
            {subfolders.length > 0 ? <p className="empty-hint">This folder only holds other folders. Pick one from the list.</p> : null}
            {!readOnly ? <Link to="/settings/agents" className="ui-button">connect an agent</Link> : null}
          </div>
        )}
      </article>

      <nav className="pane-switcher" aria-label="panes">
        {([['tree', 'folders'], ['list', 'notes'], ['reader', 'reading']] as const).map(([id, label]) => (
          <button key={id} type="button" aria-current={pane === id ? 'true' : undefined} onClick={() => setPane(id)}>
            {label}
          </button>
        ))}
        <button type="button" onClick={() => setPaletteOpen(true)}>
          jump
        </button>
      </nav>

      {paletteOpen ? (
        <CommandPalette
          tree={browse.tree}
          folderPath={browse.folder.path}
          noteSlug={browse.selectedNoteSlug ?? ''}
          shareToken={shareToken}
          readOnly={readOnly}
          onClose={closePalette}
          onToggleTheme={toggleTheme}
          onPick={(kind) => setPane(kind === 'note' ? 'reader' : 'list')}
        />
      ) : null}
    </div>
  )
}
