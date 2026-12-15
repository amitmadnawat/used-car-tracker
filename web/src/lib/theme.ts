// Light / dark / follow-the-device appearance, remembered in this browser.
// index.html applies the saved choice before the page draws (no flash).

import { useEffect, useState } from 'react'

export type Theme = 'system' | 'light' | 'dark'
const KEY = 'uct-theme'
const EVENT = 'uct-theme-change'

export function getTheme(): Theme {
  const t = localStorage.getItem(KEY)
  return t === 'light' || t === 'dark' ? t : 'system'
}

export function setTheme(t: Theme) {
  if (t === 'system') {
    localStorage.removeItem(KEY)
    delete document.documentElement.dataset.theme
  } else {
    localStorage.setItem(KEY, t)
    document.documentElement.dataset.theme = t
  }
  // Phone status bar colour follows the page.
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', dark ? '#0e0f12' : '#ffffff'))
  window.dispatchEvent(new Event(EVENT))
}

/** True when the page is currently showing the dark theme. */
export function isDark(t: Theme = getTheme()): boolean {
  return t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
}

/** The current choice, kept in step between the corner switch and Profile → Appearance. */
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, set] = useState<Theme>(getTheme)
  useEffect(() => {
    const on = () => set(getTheme())
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [])
  return [theme, setTheme]
}
