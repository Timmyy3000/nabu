// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CommandPalette } from './command-palette'

const navigate = vi.hoisted(() => vi.fn())

vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigate,
}))

const tree = {
  path: '',
  name: '',
  directNoteCount: 0,
  noteCount: 3,
  children: [
    { path: 'ideas', name: 'ideas', directNoteCount: 1, noteCount: 1, children: [] },
    {
      path: 'projects',
      name: 'projects',
      directNoteCount: 0,
      noteCount: 2,
      children: [{ path: 'projects/nabu', name: 'nabu', directNoteCount: 2, noteCount: 2, children: [] }],
    },
  ],
}

function searchResponse(results: Array<{ relPath: string; slug: string; title: string }>) {
  return new Response(JSON.stringify({ results: results.map((result) => ({ id: result.relPath, summary: null, tags: [], score: 1, reasons: [], snippet: '', ...result })) }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function renderPalette(props: Partial<Parameters<typeof CommandPalette>[0]> = {}) {
  const onClose = vi.fn()
  const onToggleTheme = vi.fn()
  render(<CommandPalette tree={tree} folderPath="ideas" noteSlug="alpha" onClose={onClose} onToggleTheme={onToggleTheme} {...props} />)
  return { onClose, onToggleTheme, input: screen.getByRole('combobox') }
}

beforeEach(() => {
  navigate.mockClear()
  vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.resolve(searchResponse([]))))
})

describe('CommandPalette', () => {
  it('opens as a labelled dialog with the input focused and folders ready to pick', () => {
    const { input } = renderPalette()

    expect(screen.getByRole('dialog', { name: 'quick jump' })).toBeInTheDocument()
    expect(input).toHaveFocus()
    expect(screen.getByRole('option', { name: /ideas/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('option', { name: /connect an agent/ })).toBeInTheDocument()
  })

  it('searches notes as you type and opens the chosen one with the keyboard', async () => {
    vi.mocked(fetch).mockImplementation(() =>
      Promise.resolve(
        searchResponse([
          { relPath: 'projects/nabu/roadmap.md', slug: 'roadmap', title: 'Nabu roadmap' },
          { relPath: 'journal/road-trip.md', slug: 'road-trip', title: 'Road trip' },
        ]),
      ),
    )
    const { input, onClose } = renderPalette()

    fireEvent.change(input, { target: { value: 'road' } })

    expect(await screen.findByRole('option', { name: /Nabu roadmap/ })).toHaveAttribute('aria-selected', 'true')
    expect(fetch).toHaveBeenCalledWith('/api/vault/search?q=road&limit=8', expect.anything())

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(screen.getByRole('option', { name: /Road trip/ })).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: /Road trip/ }).id)

    fireEvent.keyDown(input, { key: 'ArrowUp' })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(navigate).toHaveBeenCalledWith({
      to: '/',
      search: { folder: 'projects/nabu', note: 'roadmap', q: '', searchPath: '', searchTag: '' },
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('matches folders from the tree and jumps to them', async () => {
    const { input } = renderPalette()

    fireEvent.change(input, { target: { value: 'nab' } })
    fireEvent.click(await screen.findByRole('option', { name: /projects\/nabu/ }))

    expect(navigate).toHaveBeenCalledWith({
      to: '/',
      search: { folder: 'projects/nabu', note: '', q: '', searchPath: '', searchTag: '' },
    })
  })

  it('hands a query off to the full search view', async () => {
    const { input } = renderPalette()

    fireEvent.change(input, { target: { value: 'agent memory' } })
    fireEvent.click(screen.getByRole('option', { name: /search all notes/i }))

    expect(navigate).toHaveBeenCalledWith({
      to: '/',
      search: { folder: 'ideas', note: 'alpha', q: 'agent memory', searchPath: '', searchTag: '' },
    })
  })

  it('closes on escape and runs the theme action', () => {
    const { input, onClose, onToggleTheme } = renderPalette()

    fireEvent.change(input, { target: { value: 'theme' } })
    fireEvent.click(screen.getByRole('option', { name: /switch theme/i }))
    expect(onToggleTheme).toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('keeps a read-only share inside its token and hides owner actions', async () => {
    const { input } = renderPalette({ shareToken: 'read-secret', readOnly: true })

    expect(screen.queryByRole('option', { name: /connect an agent/ })).not.toBeInTheDocument()
    fireEvent.change(input, { target: { value: 'road' } })

    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/vault/search?q=road&limit=8&token=read-secret', expect.anything()))
    fireEvent.click(screen.getByRole('option', { name: /search all notes/i }))
    expect(navigate).toHaveBeenCalledWith({
      to: '/',
      search: { folder: 'ideas', note: 'alpha', q: 'road', searchPath: '', searchTag: '', token: 'read-secret' },
    })
  })
})
