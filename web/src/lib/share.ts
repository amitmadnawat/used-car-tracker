// A share link (?share=…) must survive signing in, so it is kept on this
// device until the person adds the watch or says no.

const PENDING = 'uct-pending-share'

/** Remember a ?share=… link (it must survive signing in) and tidy the address bar. */
export function capturePendingShare(): void {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('share')
  if (!code) return
  localStorage.setItem(PENDING, code)
  params.delete('share')
  const rest = params.toString()
  window.history.replaceState(null, '', window.location.pathname + (rest ? `?${rest}` : '') + window.location.hash)
}

export const pendingShare = () => localStorage.getItem(PENDING)
export const clearPendingShare = () => localStorage.removeItem(PENDING)
