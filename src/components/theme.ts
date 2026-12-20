export type ThemeName = 'scribe' | 'graphite'

const STORAGE_KEY = 'nabu-theme'

export function readTheme(): ThemeName {
  if (typeof window === 'undefined') {
    return 'scribe'
  }

  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'graphite' ? 'graphite' : 'scribe'
  } catch {
    return 'scribe'
  }
}

export function nextTheme(theme: ThemeName): ThemeName {
  return theme === 'scribe' ? 'graphite' : 'scribe'
}

export function applyTheme(theme: ThemeName) {
  document.documentElement.dataset.theme = theme
  try {
    window.localStorage.setItem(STORAGE_KEY, theme)
  } catch {
    // Storage can be blocked; the theme still applies for this page.
  }
}
