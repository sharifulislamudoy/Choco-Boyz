import { useEffect } from 'react'
import type { Match } from './db'
import { isScorer } from './matchStore'
import { useSession } from './session'
import { pullLive } from './sync'

/** Polls about every 5 seconds, only while someone else's match is live and this page is visible. */
export function useLivePoll(matches: Match[]) {
  const shared = useSession((s) => s.mode === 'shared' && s.online)
  const key = matches.filter((m) => m.status === 'live' && !m.demo && !isScorer(m)).map((m) => m.id).join()
  useEffect(() => {
    if (!shared || !key) return
    const ids = key.split(',')
    const tick = () => { if (document.visibilityState === 'visible') pullLive(ids).catch(() => {}) }
    tick()
    const t = setInterval(tick, 5000)
    return () => clearInterval(t)
  }, [shared, key])
}
