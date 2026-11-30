export type ThemeChoice = 'light' | 'dark'

const THEME_KEY = 'latte.theme'

function systemTheme(): ThemeChoice {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function savedTheme(): ThemeChoice | null {
  try {
    const value = window.localStorage.getItem(THEME_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

export function currentTheme(): ThemeChoice {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
}

const listeners = new Set<() => void>()

// Lets components follow the applied theme, including system-driven changes.
export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function apply(theme: ThemeChoice): void {
  document.documentElement.dataset.theme = theme
  listeners.forEach((listener) => listener())
}

// Follow the system setting until the user picks a theme; then keep their choice.
export function initTheme(): void {
  apply(savedTheme() ?? systemTheme())
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!savedTheme()) apply(systemTheme())
  })
}

export function setTheme(theme: ThemeChoice): void {
  apply(theme)
  try {
    window.localStorage.setItem(THEME_KEY, theme)
  } catch {
    // The choice then lasts for this page only.
  }
}
