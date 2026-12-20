export function getParentFolderPath(relPath: string): string {
  const parts = relPath.split('/')
  return parts.length <= 1 ? '' : parts.slice(0, -1).join('/')
}

export function withShareToken<T extends Record<string, unknown>>(search: T, shareToken = ''): T & { token?: string } {
  return shareToken ? { ...search, token: shareToken } : search
}

export function noteSearch(relPath: string, slug: string, shareToken = '') {
  return withShareToken({ folder: getParentFolderPath(relPath), note: slug, q: '', searchPath: '', searchTag: '' }, shareToken)
}

export function folderSearch(folderPath: string, shareToken = '') {
  return withShareToken({ folder: folderPath, note: '', q: '', searchPath: '', searchTag: '' }, shareToken)
}
