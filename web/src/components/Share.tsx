// Sharing a watch: the owner gets a link (ShareDialog); whoever opens it can
// add a copy of the watch, with its current results, to their own account
// (ImportDialog). The copy is theirs and changes independently afterwards.

import { useEffect, useState } from 'react'
import type { Watch } from '../types'
import type { DataStore, SharedWatch } from '../lib/store'
import { lakh } from '../lib/format'
import { IconClose, IconShare } from './Icons'

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="dialog-head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <IconClose width={18} height={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function summary(w: Watch): string {
  const bits = [`${w.make} ${w.model}`, `${w.yearFrom}–${w.yearTo}`]
  if (w.fuels.length) bits.push(w.fuels.join('/'))
  return bits.join(' · ')
}

export function ShareDialog({ watch, store, onClose }: { watch: Watch; store: DataStore; onClose: () => void }) {
  const [link, setLink] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    store.shareLink(watch).then(setLink, (e) => setError(e instanceof Error ? e.message : String(e)))
  }, [store, watch])

  const copy = async () => {
    if (!link) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
  }
  const name = watch.name || `${watch.make} ${watch.model}`
  const canShare = typeof navigator.share === 'function'

  return (
    <Dialog title="Share this watch" onClose={onClose}>
      <p className="dialog-lead">
        <strong>{name}</strong>
        <span className="muted"> · {summary(watch)}</span>
      </p>
      <p className="muted">
        Send this link to someone who uses Used Car Tracker. When they open it and sign in, they can add their own copy of this watch with the same filters, prices and current results. Changes either of you make later stay separate.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="share-row">
        <input readOnly value={link ?? 'Making a link…'} onFocus={(e) => e.target.select()} aria-label="Share link" />
        <button type="button" className="primary" onClick={copy} disabled={!link}>
          {copied ? 'Copied' : 'Copy link'}
        </button>
      </div>
      {canShare && link && (
        <button type="button" className="ghost share-native" onClick={() => navigator.share({ title: `Car watch: ${name}`, url: link }).catch(() => {})}>
          <IconShare width={16} height={16} /> Send with another app
        </button>
      )}
    </Dialog>
  )
}

export function ImportDialog({ code, store, onDone, onClose }: { code: string; store: DataStore; onDone: () => void; onClose: () => void }) {
  const [shared, setShared] = useState<SharedWatch | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    store.previewShare(code).then(setShared)
  }, [store, code])

  const add = async () => {
    setBusy(true)
    setError(null)
    try {
      await store.importShare(code)
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  if (shared === undefined) return null
  if (shared === null)
    return (
      <Dialog title="Shared watch" onClose={onClose}>
        <p className="muted">This share link no longer works. The watch may have been deleted. Ask for a new link.</p>
        <div className="dialog-actions">
          <button type="button" className="primary" onClick={onClose}>
            OK
          </button>
        </div>
      </Dialog>
    )

  const w = shared.watch
  return (
    <Dialog title={shared.sharedBy ? `${shared.sharedBy} shared a watch with you` : 'Someone shared a watch with you'} onClose={onClose}>
      <div className="share-preview">
        <strong>{w.name || `${w.make} ${w.model}`}</strong>
        <span className="muted">{summary(w)}</span>
        <div className="share-facts">
          <span>
            Budget <strong>{lakh(w.priceMin)}–{lakh(w.priceMax)}</strong>
          </span>
          <span>
            Alert at <strong>{lakh(w.alertPrice)}</strong>
          </span>
          <span>
            <strong>{shared.results}</strong> {shared.results === 1 ? 'car' : 'cars'} found so far
          </span>
        </div>
      </div>
      <p className="muted">
        {shared.own
          ? 'This is one of your own watches. Adding it makes a second copy.'
          : 'Adding it gives you your own copy with these results. You can change it or delete it any time, and alerts go to you.'}
      </p>
      {error && <p className="error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="ghost" onClick={onClose}>
          No thanks
        </button>
        <button type="button" className="primary" onClick={add} disabled={busy}>
          {busy ? 'Adding…' : 'Add to my watches'}
        </button>
      </div>
    </Dialog>
  )
}
