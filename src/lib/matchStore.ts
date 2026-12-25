import { create } from 'zustand'
import { canApply, type EventBody, type MatchEvent, type MatchState, replay, undo as undoEvents } from '../engine'
import { db, deviceId, holdBall, type Match, releaseBall, uuid } from './db'
import { useSession } from './session'
import { onMatchPulled, queueSync } from './sync'

interface MatchStore {
  match: Match | null
  state: MatchState | null
  missing: boolean
  saved: boolean
  /** The ball that should trigger a full-screen burst. Set only by scoring, never by undo or reload. */
  burst: MatchState['highlight']
  load: (id: string) => Promise<void>
  act: (body: EventBody) => string | null
  undo: () => void
  replaceEvents: (events: MatchEvent[]) => void
}

export const useMatch = create<MatchStore>()((set, get) => {
  let writes = 0
  function commit(match: Match, events: MatchEvent[], burst: boolean) {
    const state = replay(match.setup, events)
    const next: Match = {
      ...match, events, updatedAt: Math.max(Date.now(), match.updatedAt + 1), dirty: 1, owner: match.owner ?? deviceId,
      status: state.phase === 'finished' ? 'finished' : 'live',
    }
    holdBall(next)
    set({ match: next, state, saved: false, burst: burst ? state.highlight : null })
    const n = ++writes
    const { id, events: list, updatedAt, status, owner } = next
    const { mode } = useSession.getState()
    // Only the scorer's fields are written, so a sync finishing at the same time is not undone.
    db.matches.where('id').equals(id).and((m) => !m.deleted && (mode === 'local' || isScorer(m))).modify({ events: list, updatedAt, status, owner, dirty: 1 }).then(
      (done) => {
        if (n === writes) { releaseBall(); set({ saved: true }) }
        // Another phone took over in the same moment.
        if (!done) { if (get().match?.id === id) set({ match: null, state: null }); void get().load(id) }
        queueSync(100)
      },
      (e) => console.error('Could not save the ball', e),
    )
  }
  return {
    match: null, state: null, missing: false, saved: true, burst: null,
    load: async (id) => {
      if (get().match?.id !== id) set({ match: null, state: null, missing: false })
      const match = await db.matches.get(id)
      if (!match || match.deleted) { set({ match: null, state: null, missing: true }); return }
      const open = get().match
      // A ball may have been scored while this read was running.
      if (open?.id === id && open.updatedAt > match.updatedAt) return
      set({ match, state: replay(match.setup, match.events), missing: false, burst: null })
    },
    act: (body) => {
      const { match, state } = get()
      if (!match || !state) return 'Match is still loading'
      if (state.issues.length) return 'Fix the highlighted balls first'
      const ev = { ...body, id: uuid() } as MatchEvent
      const error = canApply(match.setup, match.events, ev)
      if (error) return error
      commit(match, [...match.events, ev], true)
      return null
    },
    undo: () => {
      const { match } = get()
      if (match && match.events.length > 1) commit(match, undoEvents(match.events), false)
    },
    replaceEvents: (events) => {
      const { match } = get()
      if (match) commit(match, events, false)
    },
  }
})

onMatchPulled((id) => { if (useMatch.getState().match?.id === id) void useMatch.getState().load(id) })

export const isScorer = (m: Match) => useSession.getState().mode === 'local' || !!m.demo || !m.owner || m.owner === deviceId
