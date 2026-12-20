import { useNavigate } from '@tanstack/react-router'
import type { KeyboardEvent } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { VaultSearchResult } from '../lib/vault/search'
import type { VaultFolderTreeNode } from '../lib/vault/types'
import { folderSearch, noteSearch, withShareToken } from './vault-links'

type PaletteItem = {
  id: string
  kind: 'note' | 'folder' | 'action'
  title: string
  detail?: string
  run: () => void
}

function flattenFolders(node: VaultFolderTreeNode, folders: VaultFolderTreeNode[] = []): VaultFolderTreeNode[] {
  if (node.path) {
    folders.push(node)
  }
  node.children.forEach((child) => flattenFolders(child, folders))
  return folders
}

/**
 * Ctrl/Cmd+K quick jump: notes from the search API, folders from the tree
 * already on the page, and a few actions. A native <dialog> supplies the focus
 * trap, the backdrop and Escape.
 */
export function CommandPalette({
  tree,
  folderPath,
  noteSlug,
  shareToken = '',
  readOnly = false,
  onClose,
  onToggleTheme,
  onPick,
}: {
  tree: VaultFolderTreeNode
  folderPath: string
  noteSlug: string
  shareToken?: string
  readOnly?: boolean
  onClose: () => void
  onToggleTheme: () => void
  onPick?: (kind: PaletteItem['kind']) => void
}) {
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<VaultSearchResult[]>([])
  const [activeIndex, setActiveIndex] = useState(0)
  const trimmed = query.trim()

  useEffect(() => {
    const dialog = dialogRef.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal()
      } else {
        dialog.setAttribute('open', '')
      }
    }
    inputRef.current?.focus()

    return () => opener?.focus()
  }, [])

  useEffect(() => {
    if (!trimmed) {
      return
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: trimmed, limit: '8' })
        if (shareToken) {
          params.set('token', shareToken)
        }
        const response = await fetch(`/api/vault/search?${params.toString()}`, { signal: controller.signal })
        const payload = response?.ok ? ((await response.json()) as { results?: VaultSearchResult[] }) : null
        if (!controller.signal.aborted) {
          setResults(payload?.results ?? [])
        }
      } catch {
        // Aborted by the next keystroke, or offline: keep what is on screen.
      }
    }, 150)

    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [trimmed, shareToken])

  const folders = useMemo(() => flattenFolders(tree), [tree])

  const items = useMemo<PaletteItem[]>(() => {
    const needle = trimmed.toLowerCase()
    const go = (search: Record<string, unknown>) => void navigate({ to: '/', search } as never)

    const notes: PaletteItem[] = (trimmed ? results : []).map((result) => ({
      id: `note:${result.relPath}`,
      kind: 'note',
      title: result.title,
      detail: result.relPath,
      run: () => go(noteSearch(result.relPath, result.slug, shareToken)),
    }))

    const matchingFolders: PaletteItem[] = folders
      .filter((folder) => folder.path.toLowerCase().includes(needle))
      .slice(0, trimmed ? 5 : 6)
      .map((folder) => ({
        id: `folder:${folder.path}`,
        kind: 'folder',
        title: folder.path,
        detail: `${folder.noteCount} note${folder.noteCount === 1 ? '' : 's'}`,
        run: () => go(folderSearch(folder.path, shareToken)),
      }))

    const actions: PaletteItem[] = [
      ...(trimmed
        ? [
            {
              id: 'action:search',
              kind: 'action' as const,
              title: `search all notes for “${trimmed}”`,
              run: () => go(withShareToken({ folder: folderPath, note: noteSlug, q: trimmed, searchPath: '', searchTag: '' }, shareToken)),
            },
          ]
        : []),
      ...(readOnly ? [] : [{ id: 'action:agent', kind: 'action' as const, title: 'connect an agent', run: () => void navigate({ to: '/settings/agents' } as never) }]),
      { id: 'action:theme', kind: 'action' as const, title: 'switch theme', run: onToggleTheme },
    ].filter((action) => action.id === 'action:search' || action.title.includes(needle))

    return [...notes, ...matchingFolders, ...actions]
  }, [folderPath, folders, navigate, noteSlug, onToggleTheme, readOnly, results, shareToken, trimmed])

  const active = Math.min(activeIndex, Math.max(items.length - 1, 0))

  function runItem(item: PaletteItem | undefined) {
    if (!item) {
      return
    }
    item.run()
    onPick?.(item.kind)
    onClose()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (items.length > 0) {
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActiveIndex((active + step + items.length) % items.length)
      }
    } else if (event.key === 'Enter') {
      event.preventDefault()
      runItem(items[active])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="palette"
      aria-label="quick jump"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="palette-field">
        <span className="search-prefix" aria-hidden="true">⌕</span>
        <input
          ref={inputRef}
          className="palette-input"
          role="combobox"
          aria-label="Jump to a note, folder or action"
          aria-expanded="true"
          aria-controls="palette-options"
          aria-activedescendant={items[active] ? `palette-option-${active}` : undefined}
          placeholder="jump to a note, folder or action"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={handleKeyDown}
        />
      </div>

      <ul id="palette-options" className="palette-options" role="listbox" aria-label="results">
        {items.map((item, index) => (
          <li
            key={item.id}
            id={`palette-option-${index}`}
            role="option"
            aria-selected={index === active}
            className="palette-option"
            onMouseMove={() => setActiveIndex(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => runItem(item)}
          >
            <span className="palette-kind">{item.kind}</span>
            <span className="palette-title">{item.title}</span>
            {item.detail ? <span className="palette-detail">{item.detail}</span> : null}
          </li>
        ))}
      </ul>

      <p className="palette-foot">↑ ↓ to move, enter to open, esc to close</p>
    </dialog>
  )
}
