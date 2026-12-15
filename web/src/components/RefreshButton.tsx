// A Refresh button with its progress: "Checking…" while the tracker reads the
// marketplaces (about a minute), "Updated" when the new data is in.

import type { RefreshState } from '../lib/refresh'
import { IconRefresh } from './Icons'

interface Props {
  state: RefreshState
  onClick: () => void
  label?: string
  compact?: boolean
}

export function RefreshButton({ state, onClick, label = 'Refresh', compact }: Props) {
  const working = state.phase === 'working'
  const text = working ? 'Checking…' : state.phase === 'done' ? 'Updated' : label
  return (
    <span className="refresh">
      <button
        type="button"
        className={`refresh-btn ${compact ? 'compact' : ''} ${working ? 'working' : ''} ${state.phase === 'done' ? 'done' : ''}`}
        onClick={onClick}
        disabled={working}
        aria-live="polite"
        title={working ? 'Reading Cars24 and CarWale now. Usually takes 1 to 2 minutes.' : 'Get the latest price and status now'}
      >
        <IconRefresh width={16} height={16} className="refresh-icon" />
        {!compact || working || state.phase === 'done' ? <span>{text}</span> : <span className="sr-only">{text}</span>}
      </button>
      {working && !compact && <span className="refresh-note">Usually 1–2 minutes</span>}
      {state.phase === 'error' && <span className="refresh-note error">{state.message}</span>}
    </span>
  )
}
