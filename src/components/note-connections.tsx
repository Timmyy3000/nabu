import { Link } from '@tanstack/react-router'
import type { VaultBacklink, VaultNoteNeighborhood } from '../lib/vault/types'
import { noteSearch } from './vault-links'

function uniqueBy<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>()
  return items.filter((item) => {
    const id = key(item)
    if (seen.has(id)) {
      return false
    }
    seen.add(id)
    return true
  })
}

/**
 * One hop around the open note: what links here, what it links to, and what
 * else sits nearby. Two lists and a centre label, joined by CSS rules, so the
 * map is real links for keyboards and screen readers.
 */
export function NoteConnections({
  title,
  neighborhood,
  fallbackBacklinks,
  shareToken = '',
  onNavigate,
}: {
  title: string
  neighborhood: VaultNoteNeighborhood | null
  fallbackBacklinks: VaultBacklink[]
  shareToken?: string
  onNavigate?: () => void
}) {
  const backlinks = uniqueBy(neighborhood?.backlinks ?? fallbackBacklinks, (link) => link.sourceRelPath)
  const outgoing = uniqueBy(neighborhood?.outgoing ?? [], (link) => link.targetRelPath)
  const unresolved = uniqueBy(neighborhood?.unresolvedOutgoing ?? [], (link) => link.raw)
  const onMap = new Set([...backlinks.map((link) => link.sourceRelPath), ...outgoing.map((link) => link.targetRelPath)])
  const related = (neighborhood?.relatedNotes ?? []).filter((note) => !onMap.has(note.relPath))
  const outgoingCount = outgoing.length + unresolved.length

  return (
    <section className="connections" aria-label="connections">
      <p className="section-label">connections</p>

      {backlinks.length === 0 && outgoingCount === 0 ? (
        <p className="empty-copy">
          Nothing links here yet, and this note links nowhere. Write <code>[[a note name]]</code> in the body to connect it.
        </p>
      ) : (
        <div className="hood-map">
          <div className="hood-side hood-in">
            <p className="hood-label" id="hood-in-label">
              linked from <span className="hood-count">{backlinks.length}</span>
            </p>
            {backlinks.length > 0 ? (
              <ul aria-labelledby="hood-in-label">
                {backlinks.map((link) => (
                  <li key={link.sourceRelPath}>
                    <Link to="/" title={link.sourceRelPath} onClick={onNavigate} search={() => noteSearch(link.sourceRelPath, link.sourceSlug, shareToken)}>
                      {link.sourceTitle}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hood-none">no backlinks yet</p>
            )}
          </div>

          <p className="hood-center" aria-hidden="true">{title}</p>

          <div className="hood-side hood-out">
            <p className="hood-label" id="hood-out-label">
              links to <span className="hood-count">{outgoingCount}</span>
            </p>
            {outgoingCount > 0 ? (
              <ul aria-labelledby="hood-out-label">
                {outgoing.map((link) => (
                  <li key={link.targetRelPath}>
                    <Link to="/" title={link.targetRelPath} onClick={onNavigate} search={() => noteSearch(link.targetRelPath, link.targetSlug, shareToken)}>
                      {link.targetTitle || link.text || link.targetSlug}
                    </Link>
                  </li>
                ))}
                {unresolved.map((link) => (
                  <li key={link.raw} className="is-unresolved" title="No note with this name yet">
                    {link.inaccessible ? <span className="inaccessible-link">{link.text ?? 'Non-accessible link'}</span> : <code>{link.raw}</code>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hood-none">no outgoing links</p>
            )}
          </div>
        </div>
      )}

      {related.length > 0 ? (
        <div className="hood-related">
          <p className="hood-label" id="hood-related-label">related</p>
          <ul aria-labelledby="hood-related-label">
            {related.map((note) => (
              <li key={note.relPath}>
                <Link to="/" title={note.relPath} onClick={onNavigate} search={() => noteSearch(note.relPath, note.slug, shareToken)}>
                  {note.title}
                </Link>
                <span className="meta-inline">{note.reasons.map((reason) => reason.replace(/-/g, ' ')).join(', ')}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}
