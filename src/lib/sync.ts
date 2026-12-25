import { db, deviceId, type Match, type Moment, type Player, type RemoteMatch, type Setting, type TeamName, uuid, wipeMatch } from './db'
import { toast, useSession } from './session'

export class ApiError extends Error {
  status: number
  body: unknown
  constructor(status: number, body: unknown) {
    super(`API error ${status}`)
    this.status = status
    this.body = body
  }
}

export async function api<T>(path: string, init?: { method?: string; json?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init?.method ?? 'GET',
    headers: init?.json === undefined ? undefined : { 'content-type': 'application/json' },
    body: init?.json === undefined ? undefined : JSON.stringify(init.json),
    credentials: 'same-origin',
  })
  const isJson = res.headers.get('content-type')?.includes('application/json')
  const body: unknown = isJson ? await res.json() : null
  if (!res.ok || !isJson) throw new ApiError(res.ok ? 501 : res.status, body)
  return body as T
}

type Remote<T> = Omit<T, 'dirty' | 'demo' | 'updatedAt'>
interface Pull {
  now: number
  players: Remote<Player>[]
  teamNames: Remote<TeamName>[]
  settings: Remote<Setting>[]
  matches: RemoteMatch[]
  moments: Remote<Moment>[]
}

const listeners = new Set<(id: string) => void>()
export const onMatchPulled = (fn: (id: string) => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

async function dropMatch(id: string) {
  await wipeMatch(id, 0)
  listeners.forEach((f) => f(id))
}

const ids = (m: { events: { id: string }[] }) => m.events.map((e) => e.id)

/**
 * The server's version is what everybody sees, so this phone follows it as soon as another phone holds the scoring.
 * Balls that only this phone knows are set aside and kept under "saved copies", never dropped.
 */
export async function applyRemoteMatch(r: RemoteMatch, force = false) {
  if (r.deleted) {
    // Deleted for everyone, even if this phone still had unsent balls.
    if (!(await db.matches.get(r.id))?.deleted) await dropMatch(r.id)
    return
  }
  let changed = false
  let aside: RemoteMatch | null = null
  await db.transaction('rw', db.matches, db.copies, async () => {
    const local = await db.matches.get(r.id)
    if (local && !force) {
      // An answer that was still on its way when something newer arrived.
      if ((r.rev ?? 0) < (local.rev ?? 0)) return
      // Still this phone's match: its unsent balls go up with the next sync.
      if (local.dirty && (!r.owner || r.owner === deviceId)) return
      if (!local.dirty && same(local.synced, ids(r)) && local.owner === r.owner && local.deleted === r.deleted && local.status === r.status) {
        if (r.rev !== local.rev) await db.matches.update(r.id, { rev: r.rev })
        return
      }
    }
    const known = new Set(ids(r))
    if (local?.dirty && !local.deleted && local.events.some((e) => !known.has(e.id))) {
      aside = { id: r.id, createdAt: local.createdAt, status: local.status, setup: local.setup, events: local.events, deleted: false, owner: deviceId }
      await db.copies.put({ id: uuid(), matchId: r.id, savedAt: Date.now(), match: aside })
    }
    const kept = aside ?? (local?.aside?.events.some((e) => !known.has(e.id)) ? local.aside : null)
    await db.matches.put({ ...r, updatedAt: Math.max(Date.now(), (local?.updatedAt ?? 0) + 1), dirty: 0, synced: ids(r), aside: kept })
    changed = true
  })
  if (changed) listeners.forEach((f) => f(r.id))
  if (aside && r.owner !== deviceId) toast('Another phone took over the scoring. This one now follows it.')
}

/** One change as the live server sends it: the steps from `from` on. */
export interface LiveMatch { type: 'match'; match: Omit<RemoteMatch, 'events' | 'deleted'>; from: number; previousId: string | null; events: RemoteMatch['events'] }
export type LiveMessage = LiveMatch | { type: 'deleted'; id: string } | { type: 'changed' }

export async function applyLive(msg: LiveMessage) {
  if (msg.type === 'deleted') return applyRemoteMatch({ id: msg.id, deleted: true } as RemoteMatch)
  if (msg.type === 'changed') return queueSync(300 + Math.random() * 1500)
  const local = await db.matches.get(msg.match.id)
  if (local?.deleted || (local && (msg.match.rev ?? 0) <= (local.rev ?? 0))) return
  if (local?.dirty) {
    // The echo of this phone's own ball, or somebody took over: then the full version is needed.
    if (msg.match.owner !== deviceId) queueSync(0)
    return
  }
  const before = local?.events ?? []
  if (msg.from > 0 && before[msg.from - 1]?.id !== msg.previousId) return queueSync(0)
  await applyRemoteMatch({ ...msg.match, deleted: false, events: [...before.slice(0, msg.from), ...msg.events] })
}

async function uploadIfNeeded(photo: string | null, id: string, kind: 'players' | 'moments') {
  if (!photo?.startsWith('data:')) return photo
  if (!useSession.getState().photos) return null
  const { url } = await api<{ url: string }>('/photos', { method: 'POST', json: { id, kind, data: photo } })
  return url
}

async function pushPlayers() {
  for (const p of await db.players.where('dirty').equals(1).toArray()) {
    if (p.demo) continue
    const photo = await uploadIfNeeded(p.photo, `${p.id}-${p.updatedAt}`, 'players')
    const { dirty: _d, demo: _x, updatedAt, ...rest } = p
    await api(`/players/${p.id}`, { method: 'PUT', json: { ...rest, photo } })
    await db.transaction('rw', db.players, async () => {
      const now = await db.players.get(p.id)
      if (now?.updatedAt === updatedAt) await db.players.update(p.id, { dirty: 0, photo: photo ?? now.photo })
    })
  }
}

async function pushMatch(m: Match) {
  if (m.deleted) {
    const res = await api<{ photosLeft?: number }>(`/matches/${m.id}`, { method: 'DELETE' }).catch((e) => { if (!(e instanceof ApiError && e.status === 404)) throw e })
    // Asked again with the next sync until the photo host has removed every picture.
    if (!res?.photosLeft) await db.matches.update(m.id, { dirty: 0 })
    return
  }
  let from = 0
  while (from < m.synced.length && from < m.events.length && m.synced[from] === m.events[from]!.id) from++
  const send = (start: number) =>
    api<{ owner: string; rev: number }>(`/matches/${m.id}`, {
      method: 'PUT',
      json: {
        deviceId, createdAt: m.createdAt, status: m.status, setup: m.setup, from: start,
        previousId: start ? m.events[start - 1]!.id : null, events: m.events.slice(start),
      },
    })
  let res: { owner: string; rev: number }
  try {
    res = await send(from).catch((e) => {
      if (e instanceof ApiError && e.status === 409) return send(0)
      throw e
    })
  } catch (e) {
    if (e instanceof ApiError && e.status === 410) return dropMatch(m.id)
    if (e instanceof ApiError && e.status === 423) {
      return applyRemoteMatch((e.body as { match: RemoteMatch }).match, true)
    }
    throw e
  }
  await db.transaction('rw', db.matches, async () => {
    const now = await db.matches.get(m.id)
    // Another phone may have taken over since.
    if (!now || (now.rev ?? 0) > res.rev) return
    await db.matches.update(m.id, { synced: ids(m), owner: res.owner, rev: res.rev, dirty: now.updatedAt === m.updatedAt ? 0 : 1 })
  })
  listeners.forEach((f) => f(m.id))
}

async function pushAll() {
  await pushPlayers()
  for (const t of await db.teamNames.where('dirty').equals(1).toArray()) {
    await api('/team-names', { method: 'PUT', json: { id: t.id, name: t.name, color: t.color, usedAt: t.usedAt } })
    await db.teamNames.update(t.id, { dirty: 0 })
  }
  for (const s of await db.settings.where('dirty').equals(1).toArray()) {
    await api(`/settings/${s.key}`, { method: 'PUT', json: { value: s.value } })
    await db.settings.update(s.key, { dirty: 0 })
  }
  for (const m of await db.matches.where('dirty').equals(1).toArray()) if (!m.demo) await pushMatch(m)
  for (const m of await db.moments.where('dirty').equals(1).toArray()) {
    if (m.demo) continue
    const photo = m.deleted ? m.photo : await uploadIfNeeded(m.photo, m.id, 'moments')
    if (!photo) continue
    if (m.deleted && photo.startsWith('data:')) { await db.moments.update(m.id, { dirty: 0 }); continue }
    const { dirty: _d, demo: _x, likes: _l, updatedAt, ...rest } = m
    await api(`/moments/${m.id}`, { method: 'PUT', json: { ...rest, photo } })
    await db.transaction('rw', db.moments, async () => {
      const now = await db.moments.get(m.id)
      if (now) await db.moments.update(m.id, { photo, dirty: now.updatedAt === updatedAt ? 0 : 1 })
    })
  }
}

/** Likes need no login. Each has its own ID, so sending one twice still counts once. */
async function pushLikes() {
  const demo = new Set((await db.moments.toArray()).filter((m) => m.demo || m.dirty).map((m) => m.id))
  const list = (await db.likes.toArray()).filter((l) => !demo.has(l.momentId)).slice(0, 50)
  if (!list.length) return
  const { counts, accepted } = await api<{ counts: Record<string, number>; accepted: string[] }>('/likes', { method: 'POST', json: { likes: list } })
  await db.transaction('rw', db.likes, db.moments, async () => {
    await db.likes.bulkDelete(accepted)
    for (const [id, likes] of Object.entries(counts)) await db.moments.update(id, { likes })
  })
}

// A new name makes every phone fetch everything once more, including phones that were stuck on an old score.
const SINCE = 'cb-since-2'
async function pull() {
  const since = Number(localStorage.getItem(SINCE) ?? 0)
  const data = await api<Pull>(`/bootstrap?since=${since}`)
  const at = Date.now()
  await db.transaction('rw', db.players, db.teamNames, db.settings, db.moments, async () => {
    for (const p of data.players) {
      const l = await db.players.get(p.id)
      if (!l?.dirty) await db.players.put({ ...p, photo: p.photo ?? l?.photo ?? null, dirty: 0, updatedAt: at })
    }
    for (const t of data.teamNames) if (!(await db.teamNames.get(t.id))?.dirty) await db.teamNames.put({ ...t, dirty: 0 })
    for (const s of data.settings) if (!(await db.settings.get(s.key))?.dirty) await db.settings.put({ ...s, dirty: 0, updatedAt: at })
    for (const m of data.moments) if (!(await db.moments.get(m.id))?.dirty) await db.moments.put({ ...m, dirty: 0, updatedAt: at })
  })
  for (const m of data.matches) await applyRemoteMatch(m)
  localStorage.setItem(SINCE, String(data.now))
}

let checkedAt = 0
export async function checkServer() {
  const { patch } = useSession.getState()
  try {
    const h = await api<{ database: boolean; photos: boolean; loggedIn: boolean; live?: string | null }>('/health')
    patch({ online: true, mode: h.database ? 'shared' : 'local', photos: h.photos, loggedIn: h.loggedIn, live: h.live ?? null })
    checkedAt = Date.now()
  } catch (e) {
    // An answer that is not ours means no API is deployed. No answer at all just means offline.
    if (e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 501)) patch({ online: true, mode: 'local' })
    else patch({ online: !(e instanceof TypeError) && navigator.onLine })
  }
}

let running: Promise<void> | null = null
let again = false
export function syncNow(): Promise<void> {
  if (running) { again = true; return running }
  running = (async () => {
    const { patch } = useSession.getState()
    do {
      again = false
      // Skipped between two balls, so that a ball reaches the others sooner.
      if (!useSession.getState().online || Date.now() - checkedAt > 30_000) await checkServer()
      const s = useSession.getState()
      if (s.mode === 'local' || !s.online) { patch({ sync: 'idle' }); return }
      patch({ sync: 'syncing' })
      try {
        // A failed upload must not keep this phone from seeing what the others did.
        let failed: unknown
        if (s.loggedIn) await pushAll().catch((e) => {
          if (e instanceof TypeError) throw e
          if (e instanceof ApiError && e.status === 401) patch({ loggedIn: false })
          else failed = e
        })
        await pushLikes().catch((e) => { if (!(e instanceof ApiError && e.status === 429)) throw e })
        await pull()
        if (failed) throw failed
        patch({ sync: 'idle' })
      } catch (e) {
        checkedAt = 0
        if (e instanceof ApiError && e.status === 401) patch({ loggedIn: false, sync: 'idle' })
        else if (e instanceof TypeError) patch({ online: false, sync: 'idle' })
        else { console.error('Sync failed', e); patch({ sync: 'error' }) }
      }
    } while (again)
  })().finally(() => { running = null })
  return running
}

let timer: ReturnType<typeof setTimeout> | undefined
let due = 0
export function queueSync(delay = 500) {
  const at = Date.now() + delay
  // A pending earlier sync is not pushed back by a later, less urgent one.
  if (timer && due <= at && delay !== 500) return
  clearTimeout(timer)
  due = at
  timer = setTimeout(() => { timer = undefined; void syncNow() }, delay)
}

export function startSync() {
  void syncNow()
  addEventListener('online', () => { useSession.getState().patch({ online: true }); queueSync() })
  addEventListener('offline', () => useSession.getState().patch({ online: false }))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') queueSync() })
  setInterval(() => { if (document.visibilityState === 'visible' && useSession.getState().mode === 'shared') void syncNow() }, 60_000)
}

/** Read-only viewers call this every few seconds while a match is live. */
export async function pullLive(knownLive: string[]) {
  const { matches } = await api<{ matches: RemoteMatch[] }>('/live')
  for (const m of matches) await applyRemoteMatch(m)
  if (knownLive.some((id) => !matches.some((m) => m.id === id))) queueSync()
}

export async function takeOver(id: string) {
  const { match } = await api<{ match: RemoteMatch }>(`/matches/${id}/lock`, { method: 'POST', json: { deviceId } })
  const local = await db.matches.get(id)
  const mine = local?.dirty ? local : local?.aside
  // Nobody scored in between: this phone's unsent balls simply continue the match.
  if (mine && mine.events.length > match.events.length && match.events.every((e, i) => e.id === mine.events[i]!.id)) await keepMine(id, mine, match)
  else await applyRemoteMatch(match, true)
}

async function keepMine(id: string, mine: Pick<RemoteMatch, 'events' | 'setup' | 'status'>, server: RemoteMatch) {
  const { events, setup, status } = mine
  const at = (await db.matches.get(id))?.updatedAt ?? 0
  await db.matches.update(id, { events, setup, status, owner: deviceId, rev: server.rev, synced: ids(server), aside: null, dirty: 1, updatedAt: Math.max(Date.now(), at + 1) })
  listeners.forEach((f) => f(id))
  queueSync()
}

/** Keeps the chosen version live. The other one stays under "saved copies". */
export async function resolveAside(id: string, keep: 'mine' | 'theirs') {
  const m = await db.matches.get(id)
  if (!m?.aside) return
  if (keep === 'theirs') { await db.matches.update(id, { aside: null }); return }
  const { match } = await api<{ match: RemoteMatch }>(`/matches/${id}/lock`, { method: 'POST', json: { deviceId } })
  await db.copies.put({ id: uuid(), matchId: id, savedAt: Date.now(), match })
  await keepMine(id, m.aside, match)
}
