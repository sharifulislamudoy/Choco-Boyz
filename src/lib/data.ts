import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useMemo } from 'react'
import { DEFAULT_RULES, type FinishedMatch, type MatchState, replay, type Rules, SUBSTITUTE } from '../engine'
import { db, type Match, type Moment, type Player, uuid } from './db'
import { queueSync } from './sync'

const NO_PLAYERS: Player[] = []
const NO_MATCHES: Match[] = []

export function usePlayers() {
  const list = useLiveQuery(async () => (await db.players.toArray()).sort((a, b) => a.name.localeCompare(b.name)))
  const all = list ?? NO_PLAYERS
  const byId = useMemo(() => new Map(all.map((p) => [p.id, p])), [all])
  const name = useCallback(
    (id: string) => (id === SUBSTITUTE ? 'Substitute' : byId.get(id)?.nickname || byId.get(id)?.name || 'Unknown player'),
    [byId],
  )
  const active = useMemo(() => all.filter((p) => !p.archived && !p.deleted), [all])
  return { loading: !list, all, active, byId, name }
}

/** Newest first, without deleted ones. */
export function useMatches() {
  const list = useLiveQuery(async () => (await db.matches.orderBy('createdAt').reverse().toArray()).filter((m) => !m.deleted))
  return { loading: !list, matches: list ?? NO_MATCHES }
}

const cache = new Map<string, { key: string; state: MatchState }>()
export function stateOf(m: Pick<Match, 'id' | 'setup' | 'events'>): MatchState {
  const key = `${m.events.length}:${m.events.map((e) => e.id).join()}`
  const hit = cache.get(m.id)
  if (hit?.key === key) return hit.state
  const state = replay(m.setup, m.events)
  cache.set(m.id, { key, state })
  return state
}

export type Period = 'month' | 'year' | 'all'
export function finishedIn(matches: Match[], period: Period): FinishedMatch[] {
  const now = new Date()
  const from = period === 'all' ? 0 : period === 'year' ? new Date(now.getFullYear(), 0, 1).getTime() : new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  return matches
    .filter((m) => m.status === 'finished' && m.createdAt >= from)
    .map((m) => ({ id: m.id, date: m.createdAt, state: stateOf(m) }))
}

export async function savePlayer(p: Omit<Player, 'dirty' | 'updatedAt'>) {
  await db.players.put({ ...p, dirty: 1, updatedAt: Date.now() })
  queueSync()
}
export async function savePlayers(list: Omit<Player, 'dirty' | 'updatedAt'>[]) {
  await db.players.bulkPut(list.map((p) => ({ ...p, dirty: 1 as const, updatedAt: Date.now() })))
  queueSync()
}
export async function updatePlayer(id: string, patch: Partial<Player>) {
  await db.players.update(id, { ...patch, dirty: 1, updatedAt: Date.now() })
  queueSync()
}

export async function rememberTeam(name: string, color: string) {
  const n = name.trim()
  if (!n) return
  await db.teamNames.put({ id: n.toLowerCase(), name: n, color, usedAt: Date.now(), dirty: 1 })
}

export async function loadHouseRules(): Promise<Rules> {
  const s = await db.settings.get('houseRules')
  return { ...DEFAULT_RULES, ...((s?.value as Partial<Rules>) ?? {}) }
}
export async function saveHouseRules(value: Rules) {
  await db.settings.put({ key: 'houseRules', value, dirty: 1, updatedAt: Date.now() })
}

export async function deleteMatch(id: string) {
  await db.matches.update(id, { deleted: true, dirty: 1, conflict: null, updatedAt: Date.now() })
  queueSync()
}

// Likes: localStorage remembers what this device liked, the database holds the total.
const LIKED = 'cb-liked'
export const likedIds = (): string[] => {
  try { return JSON.parse(localStorage.getItem(LIKED) ?? '[]') as string[] } catch { return [] }
}
export async function likeMoment(id: string): Promise<boolean> {
  const liked = likedIds()
  if (liked.includes(id)) return false
  localStorage.setItem(LIKED, JSON.stringify([...liked, id]))
  await db.likes.put({ id: uuid(), momentId: id })
  queueSync()
  return true
}

export function useMoments() {
  const list = useLiveQuery(async () => {
    const [moments, likes] = await Promise.all([db.moments.orderBy('createdAt').reverse().toArray(), db.likes.toArray()])
    const waiting = new Map<string, number>()
    likes.forEach((l) => waiting.set(l.momentId, (waiting.get(l.momentId) ?? 0) + 1))
    return moments.filter((m) => !m.deleted).map((m): Moment => ({ ...m, likes: m.likes + (waiting.get(m.id) ?? 0) }))
  })
  return { loading: !list, moments: list ?? [] }
}

export const formatDate = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
