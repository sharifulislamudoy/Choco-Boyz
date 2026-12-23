import { db, deviceId, type Match, type Moment, type Player, type RemoteMatch, type Setting, type TeamName, uuid, wipeMatch } from './db'
import { useSession } from './session'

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

export async function applyRemoteMatch(r: RemoteMatch, force = false) {
  if (r.deleted) {
    // Deleted for everyone, even if this phone still had unsent balls.
    if (!(await db.matches.get(r.id))?.deleted) await dropMatch(r.id)
    return
  }
  let changed = false
  await db.transaction('rw', db.matches, async () => {
    const local = await db.matches.get(r.id)
    if (local && (local.dirty || local.conflict) && !force) return
    const ids = r.events.map((e) => e.id)
    if (local && !force && same(local.synced, ids) && local.owner === r.owner && local.deleted === r.deleted && local.status === r.status) return
    await db.matches.put({ ...r, updatedAt: Date.now(), dirty: 0, synced: ids, conflict: null })
    changed = true
  })
  if (changed) listeners.forEach((f) => f(r.id))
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
    api<{ owner: string }>(`/matches/${m.id}`, {
      method: 'PUT',
      json: {
        deviceId, createdAt: m.createdAt, status: m.status, setup: m.setup, from: start,
        previousId: start ? m.events[start - 1]!.id : null, events: m.events.slice(start),
      },
    })
  let res: { owner: string }
  try {
    res = await send(from).catch((e) => {
      if (e instanceof ApiError && e.status === 409) return send(0)
      throw e
    })
  } catch (e) {
    if (e instanceof ApiError && e.status === 410) return dropMatch(m.id)
    if (e instanceof ApiError && e.status === 423) {
      const { match } = e.body as { match: RemoteMatch }
      const ids = match.events.map((x) => x.id)
      if (same(ids, m.events.map((x) => x.id))) await applyRemoteMatch(match, true)
      else await db.matches.update(m.id, { conflict: match, owner: match.owner })
      listeners.forEach((f) => f(m.id))
      return
    }
    throw e
  }
  const sent = m.events.map((e) => e.id)
  await db.transaction('rw', db.matches, async () => {
    const now = await db.matches.get(m.id)
    if (!now) return
    await db.matches.update(m.id, { synced: sent, owner: res.owner, dirty: now.updatedAt === m.updatedAt ? 0 : 1 })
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
  for (const m of await db.matches.where('dirty').equals(1).toArray()) if (!m.demo && !m.conflict) await pushMatch(m)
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

async function pull() {
  const since = Number(localStorage.getItem('cb-since') ?? 0)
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
  localStorage.setItem('cb-since', String(data.now))
}

export async function checkServer() {
  const { patch } = useSession.getState()
  try {
    const h = await api<{ database: boolean; photos: boolean; loggedIn: boolean }>('/health')
    patch({ online: true, mode: h.database ? 'shared' : 'local', photos: h.photos, loggedIn: h.loggedIn })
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
      await checkServer()
      const s = useSession.getState()
      if (s.mode === 'local' || !s.online) { patch({ sync: 'idle' }); return }
      patch({ sync: 'syncing' })
      try {
        if (s.loggedIn) await pushAll()
        await pushLikes().catch((e) => { if (!(e instanceof ApiError && e.status === 429)) throw e })
        await pull()
        patch({ sync: 'idle' })
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) patch({ loggedIn: false, sync: 'idle' })
        else if (e instanceof TypeError) patch({ online: false, sync: 'idle' })
        else { console.error('Sync failed', e); patch({ sync: 'error' }) }
      }
    } while (again)
  })().finally(() => { running = null })
  return running
}

let timer: ReturnType<typeof setTimeout> | undefined
export function queueSync() {
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), 500)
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
  if (local?.dirty) await db.matches.update(id, { conflict: match, owner: match.owner })
  else await applyRemoteMatch(match, true)
  listeners.forEach((f) => f(id))
}

/** Keeps the chosen version live and files the other one under "saved copies". Nothing is thrown away. */
export async function resolveConflict(id: string, keep: 'mine' | 'theirs') {
  const m = await db.matches.get(id)
  if (!m?.conflict) return
  const mine: RemoteMatch = { id, createdAt: m.createdAt, status: m.status, setup: m.setup, events: m.events, deleted: false, owner: deviceId }
  const copy = (match: RemoteMatch) => db.copies.put({ id: uuid(), matchId: id, savedAt: Date.now(), match })
  if (keep === 'theirs') {
    await copy(mine)
    await applyRemoteMatch(m.conflict, true)
  } else {
    const { match } = await api<{ match: RemoteMatch }>(`/matches/${id}/lock`, { method: 'POST', json: { deviceId } })
    await copy(match)
    await db.matches.update(id, { conflict: null, owner: deviceId, synced: match.events.map((e) => e.id), dirty: 1, updatedAt: Date.now() })
    listeners.forEach((f) => f(id))
    queueSync()
  }
}
