import Dexie, { type EntityTable } from 'dexie'
import type { MatchEvent, MatchSetup, StatFix } from '../engine'

export type Role = 'Batter' | 'Bowler' | 'All-rounder' | 'Wicketkeeper'

export interface Player {
  id: string
  name: string
  nickname: string
  photo: string | null
  jersey: string
  role: Role
  batting: 'Right' | 'Left'
  bowling: string
  archived: boolean
  deleted: boolean
  /** Career figures corrected by hand. */
  stats?: StatFix | null
  demo?: boolean
  dirty: 0 | 1
  updatedAt: number
}
export interface TeamName { id: string; name: string; color: string; usedAt: number; dirty: 0 | 1 }

export interface Match {
  id: string
  createdAt: number
  updatedAt: number
  status: 'live' | 'finished'
  setup: MatchSetup
  events: MatchEvent[]
  deleted: boolean
  demo?: boolean
  dirty: 0 | 1
  /** Event IDs the server has confirmed, in order. */
  synced: string[]
  /** Device holding the scoring lock. */
  owner: string | null
  /** When the server last changed it. An answer older than this is ignored. */
  rev?: number
  /** This phone's own version, set aside because another phone took over while it still had unsent balls. */
  aside?: RemoteMatch | null
}
export interface RemoteMatch {
  id: string
  createdAt: number
  status: 'live' | 'finished'
  setup: MatchSetup
  events: MatchEvent[]
  deleted: boolean
  owner: string | null
  rev?: number
}
export interface Moment {
  id: string
  photo: string
  width: number
  height: number
  caption: string
  matchId: string | null
  createdAt: number
  likes: number
  deleted: boolean
  demo?: boolean
  dirty: 0 | 1
  updatedAt: number
}
export interface PendingLike { id: string; momentId: string }
export interface Setting { key: string; value: unknown; dirty: 0 | 1; updatedAt: number }
/** A version of a match that was set aside when resolving a conflict. */
export interface SavedCopy { id: string; matchId: string; savedAt: number; match: RemoteMatch }

export const db = new Dexie('choco-boyz') as Dexie & {
  players: EntityTable<Player, 'id'>
  teamNames: EntityTable<TeamName, 'id'>
  matches: EntityTable<Match, 'id'>
  moments: EntityTable<Moment, 'id'>
  likes: EntityTable<PendingLike, 'id'>
  settings: EntityTable<Setting, 'key'>
  copies: EntityTable<SavedCopy, 'id'>
}
db.version(1).stores({
  players: 'id, dirty', teamNames: 'id, usedAt, dirty', matches: 'id, createdAt, status, dirty', moments: 'id, createdAt, dirty',
  likes: 'id, momentId', settings: 'key, dirty', copies: 'id, matchId',
})

/**
 * The database saves a moment after the score is shown. Until it has, the newest state of the match also stands in
 * localStorage, which is written at once, so that closing or refreshing the page straight after a tap loses no ball.
 */
type LastBall = Pick<Match, 'id' | 'events' | 'updatedAt' | 'status' | 'owner'>
const LAST_BALL = 'cb-last-ball'
export function holdBall({ id, events, updatedAt, status, owner }: LastBall) {
  try { localStorage.setItem(LAST_BALL, JSON.stringify({ id, events, updatedAt, status, owner } satisfies LastBall)) } catch { /* storage full or blocked: the database still saves */ }
}
export function releaseBall() {
  try { localStorage.removeItem(LAST_BALL) } catch { /* nothing was held */ }
}
// Runs before the first query of the app is answered.
db.on('ready', async () => {
  try {
    const held = JSON.parse(localStorage.getItem(LAST_BALL) ?? 'null') as LastBall | null
    if (!held) return
    const { id, ...ball } = held
    const match = await db.matches.get(id)
    if (match && match.updatedAt < ball.updatedAt) await db.matches.update(id, { ...ball, dirty: 1 })
    releaseBall()
  } catch (e) { console.error('Could not bring back the last ball', e) }
})

/**
 * Takes a match and everything that belongs to it off this device. A bare marker stays, so that an old backup or a late
 * answer from the server does not bring it back; `dirty` says whether the server still has to be told.
 */
export async function wipeMatch(id: string, dirty: 0 | 1) {
  await db.transaction('rw', db.matches, db.moments, db.likes, db.copies, async () => {
    const match = await db.matches.get(id)
    const photos = (await db.moments.toArray()).filter((m) => m.matchId === id)
    await db.likes.where('momentId').anyOf(photos.map((m) => m.id)).delete()
    await db.copies.where('matchId').equals(id).delete()
    const now = Date.now()
    if (match?.demo) {
      await db.moments.bulkDelete(photos.map((m) => m.id))
      await db.matches.delete(id)
      return
    }
    await db.moments.bulkPut(photos.map((m) => ({ ...m, photo: '', caption: '', likes: 0, matchId: null, deleted: true, dirty: 0 as const, updatedAt: now })))
    await db.matches.put({ id, createdAt: match?.createdAt ?? now, updatedAt: now, status: 'finished', setup: {} as MatchSetup, events: [], deleted: true, dirty, synced: [], owner: null })
  })
}

/** Works on plain http too, where crypto.randomUUID is missing. */
export function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

export const deviceId = (() => {
  let id = localStorage.getItem('cb-device')
  if (!id) { id = uuid(); localStorage.setItem('cb-device', id) }
  return id
})()
