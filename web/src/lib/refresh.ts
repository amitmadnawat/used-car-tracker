// The Refresh buttons: ask the tracker for fresh data, then wait for it.
//
// Pressing Refresh starts the tracker on GitHub Actions (through the site's
// /api/refresh endpoint). It takes about a minute to start and read the
// pages, so we check every few seconds whether the results are in, then
// reload the page's data.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { DataStore } from './store'

export type RefreshState =
  | { phase: 'idle' }
  | { phase: 'working'; since: string }
  | { phase: 'done'; at: number }
  | { phase: 'error'; message: string }

const POLL_MS = 6000
const GIVE_UP_MS = 5 * 60_000

export function useRefresh(store: DataStore, reload: () => Promise<void> | void, listingIds?: string[]) {
  const [state, setState] = useState<RefreshState>({ phase: 'idle' })
  const timer = useRef<number | undefined>(undefined)
  const ids = listingIds?.join(',')

  useEffect(() => {
    return () => window.clearTimeout(timer.current)
  }, [])

  // A finished refresh shows "Updated" briefly, then goes back to idle.
  useEffect(() => {
    if (state.phase !== 'done') return
    const t = window.setTimeout(() => setState({ phase: 'idle' }), 4000)
    return () => window.clearTimeout(t)
  }, [state])

  const start = useCallback(async () => {
    const targets = ids ? ids.split(',') : undefined
    let since: string
    try {
      since = await store.requestRefresh(targets)
    } catch (e) {
      setState({ phase: 'error', message: e instanceof Error ? e.message : String(e) })
      return
    }
    setState({ phase: 'working', since })
    const began = Date.now()
    const poll = async () => {
      let done = false
      try {
        done = await store.refreshDone(since, targets)
      } catch {
        // a network blip: keep waiting
      }
      if (done) {
        await reload()
        setState({ phase: 'done', at: Date.now() })
      } else if (Date.now() - began > GIVE_UP_MS) {
        await reload()
        setState({ phase: 'error', message: 'Still running. The latest data will appear here when it finishes.' })
      } else {
        timer.current = window.setTimeout(poll, POLL_MS)
      }
    }
    timer.current = window.setTimeout(poll, POLL_MS)
  }, [store, reload, ids])

  return { state, start }
}
