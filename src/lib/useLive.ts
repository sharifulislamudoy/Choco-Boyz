import { useEffect } from 'react'
import type { Match } from './db'
import { isScorer } from './matchStore'
import { useSession } from './session'
import { pullLive } from './sync'

const RECENT = 12 * 3600_000
/**
 * Asks for the live score while a match is on and no live server is connected: every 5 seconds when watching, every
 * 15 when this phone thinks that it is the scorer, because another phone may have taken over.
 */
export function useLivePoll(matches: Match[]) {
  const shared = useSession((s) => s.mode === 'shared' && s.online && !s.realtime)
  const live = matches.filter((m) => m.status === 'live' && !m.demo && m.synced.length > 0 && Date.now() - m.createdAt < RECENT)
  const slow = live.every(isScorer)
  const key = live.map((m) => m.id).join()
  useEffect(() => {
    if (!shared || !key) return
    const ids = key.split(',')
    const tick = () => { if (document.visibilityState === 'visible') pullLive(ids).catch(() => {}) }
    tick()
    const t = setInterval(tick, slow ? 15_000 : 5000)
    return () => clearInterval(t)
  }, [shared, key, slow])
}
