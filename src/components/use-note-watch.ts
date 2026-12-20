import { useEffect, useRef } from 'react'

export const NOTE_WATCH_INTERVAL_MS = 10_000

type NoteWatchInput = {
  relPath: string | null
  hash: string | null
  shareToken?: string
  onChange: () => void
}

/**
 * Tells the page when the open note changes on disk, which is how an agent's
 * write shows up while a person is reading or editing.
 *
 * ponytail: polls the note while the tab is visible. Swap for server-sent
 * events when the server emits index-rebuild notifications.
 */
export function useNoteWatch(input: NoteWatchInput) {
  const latest = useRef(input)
  useEffect(() => {
    latest.current = input
  })

  const relPath = input.relPath

  useEffect(() => {
    if (!relPath) {
      return
    }

    const watchedPath = relPath
    let reported: string | null = null
    let stopped = false

    async function check() {
      if (document.visibilityState === 'hidden') {
        return
      }

      try {
        const params = new URLSearchParams({ path: watchedPath })
        if (latest.current.shareToken) {
          params.set('token', latest.current.shareToken)
        }
        const response = await fetch(`/api/vault/notes/by-path?${params.toString()}`)
        const payload = response?.ok ? ((await response.json()) as { note?: { rawContentHash?: string } }) : null
        const hash = payload?.note?.rawContentHash

        if (!stopped && hash && hash !== latest.current.hash && hash !== reported) {
          reported = hash
          latest.current.onChange()
        }
      } catch {
        // Offline or mid-deploy: try again on the next tick.
      }
    }

    const timer = window.setInterval(() => void check(), NOTE_WATCH_INTERVAL_MS)
    const onVisibility = () => void check()
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [relPath])
}
