import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { createApp, type Db } from './app.js'
import { checkPasscode, createSession, hashPasscode, validSession } from './auth.js'
import * as schema from './schema.js'
import { googleCode } from './site.js'

const SECRET = 'x'.repeat(40)
const HASH = hashPasscode('friday-night')
let app: ReturnType<typeof createApp>
let cookie = ''
let hostDown = false
const told: string[] = []
const removed: string[] = []
const call = async (method: string, path: string, json?: unknown, opts: { auth?: boolean; ip?: string } = {}) => {
  const res = await app.request(`/api${path}`, {
    method,
    headers: { ...(json === undefined ? {} : { 'content-type': 'application/json' }), ...(opts.auth === false ? {} : { cookie }), 'x-real-ip': opts.ip ?? '1.1.1.1' },
    body: json === undefined ? undefined : JSON.stringify(json),
  })
  return { status: res.status, headers: res.headers, body: (await res.json()) as any } // eslint-disable-line @typescript-eslint/no-explicit-any
}
const ids = Array.from({ length: 4 }, () => randomUUID())
const player = (id: string) => ({ id, name: `P ${id.slice(0, 4)}`, nickname: '', photo: null, jersey: '7', role: 'Batter', batting: 'Right', bowling: 'None', archived: false, deleted: false })
const rules = { overs: 2, maxOversPerBowler: 1, ballsPerOver: 6, lbw: false, byes: true, legByes: false, freeHit: true, wideRuns: 1, noBallRuns: 1, bouncerLimit: 1, lastBatterAlone: false }
const setup = { teams: [{ name: 'A', color: '#ffffff', players: ids.slice(0, 2) }, { name: 'B', color: '#000000', players: ids.slice(2) }], rules, toss: { winner: 0, decision: 'bat' }, battingFirst: 0 }
const start = () => ({ id: randomUUID(), type: 'innings_start', batting: 0, striker: ids[0], nonStriker: ids[1], bowler: ids[2] })
const ball = (runs: number) => ({ id: randomUUID(), type: 'ball', extra: 'none', runs, boundary: false })
type Ev = ReturnType<typeof start> | ReturnType<typeof ball>
const put = (id: string, device: string, events: Ev[], from = 0) =>
  call('PUT', `/matches/${id}`, { deviceId: device, createdAt: Date.now(), status: 'live', setup, from, previousId: from ? events[from - 1]!.id : null, events: events.slice(from) })
const stored = async (id: string) => (await call('GET', '/bootstrap')).body.matches.find((m: { id: string }) => m.id === id)

beforeAll(async () => {
  const db = drizzle(new PGlite(), { schema })
  await migrate(db, { migrationsFolder: 'drizzle' })
  app = createApp({ db: db as unknown as Db, passcodeHash: HASH, sessionSecret: SECRET, secureCookies: true, telegram: { token: 't', chat: '1' }, notify: async (_c, text) => { told.push(text) }, site: 'https://cb.example', remove: async (_c, url) => { if (hostDown) throw new Error('down'); removed.push(url) }, cloudinary: { cloud: 'c', key: 'k', secret: 's' }, upload: async (_c, kind, id) => `https://res.cloudinary.com/c/${kind}/${id}.webp` })
  const res = await call('POST', '/login', { passcode: 'friday-night' })
  expect(res.status).toBe(200)
  const set = res.headers.get('set-cookie')!
  expect(set).toMatch(/HttpOnly/)
  expect(set).toMatch(/Secure/)
  expect(set).toMatch(/SameSite=Strict/)
  cookie = set.split(';')[0]!
  for (const id of ids) expect((await call('PUT', `/players/${id}`, player(id))).status).toBe(200)
}, 60000)

describe('access', () => {
  it('checks passcodes and sessions', () => {
    expect(checkPasscode('friday-night', HASH)).toBe(true)
    expect(checkPasscode('friday', HASH)).toBe(false)
    const s = createSession(SECRET, HASH)
    expect(validSession(s, SECRET, HASH)).toBe(true)
    expect(validSession(s.replace(/^\d/, '9'), SECRET, HASH)).toBe(false)
    expect(validSession(s, SECRET, hashPasscode('new one'))).toBe(false)
    expect(validSession(createSession(SECRET, HASH, 0), SECRET, HASH)).toBe(false)
  })
  it('refuses every write without a login', async () => {
    const id = randomUUID()
    for (const [m, p] of [['PUT', `/players/${id}`], ['PUT', '/team-names'], ['PUT', '/settings/houseRules'], ['PUT', `/matches/${id}`], ['POST', `/matches/${id}/lock`], ['DELETE', `/matches/${id}`], ['POST', '/photos'], ['PUT', `/moments/${id}`]] as const)
      expect((await call(m, p, {}, { auth: false })).status, `${m} ${p}`).toBe(401)
    expect((await call('GET', '/bootstrap', undefined, { auth: false })).status).toBe(200)
  })
  it('slows down passcode guessing', async () => {
    const codes = []
    for (let i = 0; i < 12; i++) codes.push((await call('POST', '/login', { passcode: 'nope' }, { ip: '9.9.9.9' })).status)
    expect(codes.slice(0, 10).every((x) => x === 401)).toBe(true)
    expect(codes.at(-1)).toBe(429)
  })
  it('answers "not configured" without a database', async () => {
    const bare = createApp({ db: null, passcodeHash: undefined, sessionSecret: undefined, cloudinary: null, secureCookies: true })
    expect(await (await bare.request('/api/health')).json()).toEqual({ database: false, photos: false, loggedIn: false, live: null, telegram: false })
    expect((await bare.request('/api/bootstrap')).status).toBe(501)
  })
})

describe('matches', () => {
  it('appends, retries, undoes and edits without duplicates', async () => {
    const id = randomUUID()
    const events: Ev[] = [start(), ball(1), ball(2)]
    expect((await put(id, 'device-one', events)).status).toBe(200)
    events.push(ball(3))
    expect((await put(id, 'device-one', events, 3)).status).toBe(200)
    expect((await put(id, 'device-one', events, 3)).status).toBe(200)
    expect((await stored(id)).events).toEqual(events)
    const shorter = events.slice(0, 2)
    expect((await put(id, 'device-one', shorter, 2)).status).toBe(200)
    expect((await stored(id)).events).toEqual(shorter)
    const other = [start(), ball(1), ball(1)]
    expect((await put(id, 'device-one', other, 2)).status).toBe(409)
  })
  it('lets one device score until another takes over', async () => {
    const id = randomUUID()
    const events: Ev[] = [start(), ball(1)]
    await put(id, 'device-one', events)
    const locked = await put(id, 'device-two', [...events, ball(6)])
    expect(locked.status).toBe(423)
    expect(locked.body.match.events).toEqual(events)
    expect((await call('POST', `/matches/${id}/lock`, { deviceId: 'device-two' })).body.match.owner).toBe('device-two')
    expect((await put(id, 'device-two', [...events, ball(6)], 2)).status).toBe(200)
    expect((await put(id, 'device-one', [...events, ball(4)], 2)).status).toBe(423)
    expect((await call('GET', '/live', undefined, { auth: false })).body.matches.some((m: { id: string }) => m.id === id)).toBe(true)
  })
  it('rejects malformed events', async () => {
    const res = await call('PUT', `/matches/${randomUUID()}`, { deviceId: 'device-one', createdAt: 1, status: 'live', setup, from: 0, previousId: null, events: [{ id: randomUUID(), type: 'ball', extra: 'none', runs: 999 }] })
    expect(res.status).toBe(400)
  })
  it('keeps corrected figures, also when an older phone saves the player without them', async () => {
    // Every figure the app can correct, read from its own list.
    const names = [...readFileSync('src/engine/fix.ts', 'utf8').match(/COUNTS = \[([^\]]+)\]/)![1]!.matchAll(/'(\w+)'/g)].map((m) => m[1]!)
    expect(names).toContain('potm')
    const stats = { add: Object.fromEntries(names.map((k, i) => [k, i - 5])), highest: { to: { runs: 40, out: true }, was: null } }
    const stored = async () => (await call('GET', '/bootstrap')).body.players.find((x: { id: string }) => x.id === ids[1]).stats
    expect((await call('PUT', `/players/${ids[1]}`, { ...player(ids[1]!), stats })).status).toBe(200)
    expect(await stored()).toEqual(stats)
    await call('PUT', `/players/${ids[1]}`, player(ids[1]!))
    expect(await stored()).toEqual(stats)
    await call('PUT', `/players/${ids[1]}`, { ...player(ids[1]!), stats: null })
    expect(await stored()).toBeNull()
    expect((await call('PUT', `/players/${ids[1]}`, { ...player(ids[1]!), stats: { add: { points: 5 } } })).status).toBe(400)
  })
  it('archives instead of deleting a player with history', async () => {
    await call('PUT', `/players/${ids[0]}`, { ...player(ids[0]!), deleted: true })
    const p = (await call('GET', '/bootstrap')).body.players.find((x: { id: string }) => x.id === ids[0])
    expect(p).toMatchObject({ deleted: false, archived: true })
  })
})

describe('search pages', () => {
  const get = async (path: string) => { const r = await app.request(path); return { status: r.status, text: await r.text(), headers: r.headers } }
  it('deleting a match removes its balls, photos and likes, and no phone can bring it back', async () => {
    const [id, other, pic, keep] = Array.from({ length: 4 }, () => randomUUID()) as [string, string, string, string]
    const events = [start(), ball(6)]
    await put(id, 'device-1', events)
    await put(other, 'device-1', [start(), ball(2)])
    const photo = (x: string, matchId: string) => ({ id: x, photo: `https://res.cloudinary.com/c/${x}.webp`, width: 10, height: 10, caption: 'Six!', matchId, createdAt: 1, deleted: false })
    await call('PUT', `/moments/${pic}`, photo(pic, id))
    await call('PUT', `/moments/${keep}`, photo(keep, other))
    await call('POST', '/likes', { likes: [{ id: randomUUID(), momentId: pic }] })

    // The photo host is down at first: the rest goes at once, the picture with the next try.
    hostDown = true
    expect((await call('DELETE', `/matches/${id}`)).body).toEqual({ ok: true, photosLeft: 1 })
    hostDown = false
    expect((await call('DELETE', `/matches/${id}`)).body).toEqual({ ok: true, photosLeft: 0 })
    expect(removed).toEqual([`https://res.cloudinary.com/c/${pic}.webp`])

    const { matches, moments } = (await call('GET', '/bootstrap')).body
    const find = (l: { id: string }[], x: string) => l.find((m) => m.id === x)
    expect(find(matches, id)).toMatchObject({ deleted: true, events: [], setup: {} })
    expect(find(moments, pic)).toMatchObject({ deleted: true, photo: '', caption: '', matchId: null, likes: 0 })
    expect(find(matches, other)).toMatchObject({ deleted: false })
    expect(find(moments, keep)).toMatchObject({ deleted: false, matchId: other })

    expect((await put(id, 'device-1', events)).status).toBe(410)
    expect((await call('POST', `/matches/${id}/lock`, { deviceId: 'device-2' })).status).toBe(404)
    await call('PUT', `/moments/${pic}`, photo(pic, id))
    const after = (await call('GET', '/bootstrap')).body
    expect(find(after.moments, pic)).toMatchObject({ deleted: true, photo: '' })
    expect(find(after.matches, id)).toMatchObject({ events: [] })
  })
  it('counts every visit, tells Telegram, and leaves out robots and floods', async () => {
    const visit = (json: unknown, ip: string) => call('POST', '/visits', json, { auth: false, ip })
    expect((await visit({ page: '/' }, '9.9.9.1')).body).toEqual({ count: 1 })
    expect((await visit({ page: '/rankings' }, '9.9.9.1')).body).toEqual({ count: 2 })
    expect((await visit({ page: '/<b>buy this</b>' }, '9.9.9.2')).body).toEqual({ count: 3 })
    expect(told).toHaveLength(3)
    expect(told[1]).toMatch(/Page: \/rankings\nTime: .+ \(Dhaka\)\nTotal visits: 2$/)
    expect(told[2]).toContain('Page: Home')
    const agent = async (ua: string) => (await app.request('/api/visits', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': ua, 'x-real-ip': '9.9.9.3' }, body: '{"page":"/"}' })).json()
    expect(await agent('Mozilla/5.0 (compatible; Googlebot/2.1)')).toEqual({ count: 3 })
    expect(await agent('Mozilla/5.0 (Linux; Android 11; CUBOT X50)')).toEqual({ count: 4 })
    for (let i = 0; i < 35; i++) await visit({ page: '/' }, '9.9.9.4')
    expect((await visit({ page: '/' }, '9.9.9.5')).body).toEqual({ count: 35 })
    expect(told).toHaveLength(35)
    expect((await call('GET', '/health')).body.telegram).toBe(true)
  })
  it('gives every photo a page and a sitemap entry, and drops deleted ones', async () => {
    const id = randomUUID()
    const photo = { id, photo: 'https://res.cloudinary.com/c/six.webp', width: 10, height: 10, caption: 'Big <b>six</b> </script>', matchId: null, createdAt: 1, deleted: false }
    expect((await call('PUT', `/moments/${id}`, photo)).status).toBe(200)
    const page = await get(`/photos/${id}`)
    expect(page.status).toBe(200)
    expect(page.text).toContain('Big &lt;b&gt;six&lt;/b&gt;')
    expect(page.text).not.toContain('<b>six')
    expect(page.text.match(/<\/script>/g)).toHaveLength(1)
    expect((await get('/photos')).text).toContain(`/photos/${id}`)
    const map = await get('/sitemap.xml')
    expect(map.headers.get('content-type')).toContain('xml')
    expect(map.text).toContain(`<loc>https://cb.example/photos/${id}</loc>`)
    expect(map.text).toContain('<image:loc>https://res.cloudinary.com/c/six.webp</image:loc>')
    await call('PUT', `/moments/${id}`, { ...photo, deleted: true })
    expect((await get(`/photos/${id}`)).status).toBe(404)
    expect((await get('/sitemap.xml')).text).not.toContain(id)
    expect((await get('/photos/nonsense')).status).toBe(404)
  })
  it('reads the verification code in any form Google shows it', () => {
    const code = 'abcDEF123_-xyz456'
    for (const v of [code, ` ${code} `, `<meta name="google-site-verification" content="${code}" />`, `google-site-verification=${code}`]) expect(googleCode({ GOOGLE_SITE_VERIFICATION: v })).toBe(code)
    expect(googleCode({ GOOGLE_SITE_VERIFICATION: '"><script>' })).toBeNull()
  })
})

describe('moments', () => {
  const moment = (id: string) => ({ id, photo: 'https://res.cloudinary.com/c/x.webp', width: 10, height: 10, caption: '', matchId: null, createdAt: 1, deleted: false })
  it('counts a retried like once and a new like again', async () => {
    const id = randomUUID()
    await call('PUT', `/moments/${id}`, moment(id))
    const like = { id: randomUUID(), momentId: id }
    expect((await call('POST', '/likes', { likes: [like] }, { auth: false })).body.counts[id]).toBe(1)
    expect((await call('POST', '/likes', { likes: [like] }, { auth: false })).body.counts[id]).toBe(1)
    expect((await call('POST', '/likes', { likes: [{ id: randomUUID(), momentId: id }] }, { auth: false })).body.counts[id]).toBe(2)
    const gone = { id: randomUUID(), momentId: randomUUID() }
    expect((await call('POST', '/likes', { likes: [gone] }, { auth: false })).body).toEqual({ counts: {}, accepted: [gone.id] })
  })
  it('only accepts real images and our own photo host', async () => {
    const webp = Buffer.concat([Buffer.from('RIFF0000WEBP'), Buffer.alloc(40)]).toString('base64')
    expect((await call('POST', '/photos', { id: 'a', kind: 'moments', data: `data:image/webp;base64,${webp}` })).body.url).toContain('/moments/a')
    const html = Buffer.from('<script>alert(1)</script>'.repeat(4)).toString('base64')
    expect((await call('POST', '/photos', { id: 'a', kind: 'moments', data: `data:image/webp;base64,${html}` })).status).toBe(415)
    const id = randomUUID()
    expect((await call('PUT', `/moments/${id}`, { ...moment(id), photo: 'https://evil.example/x.png' })).status).toBe(400)
  })
})

describe('live updates', () => {
  const live = { socket: 'wss://live.example/live', publish: 'https://live.example/publish', secret: 'a-very-long-live-secret' }
  it('sends each ball to the live server, without its secret reaching a phone', async () => {
    const db = drizzle(new PGlite(), { schema })
    await migrate(db, { migrationsFolder: 'drizzle' })
    const api = createApp({ db: db as unknown as Db, passcodeHash: HASH, sessionSecret: SECRET, secureCookies: true, cloudinary: null, live })
    const sent: { url: string; auth: string | null; body: any }[] = [] // eslint-disable-line @typescript-eslint/no-explicit-any
    let down = false
    const real = globalThis.fetch
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      if (down) throw new Error('down')
      sent.push({ url, auth: new Headers(init.headers).get('authorization'), body: JSON.parse(init.body as string) })
      return new Response('{}')
    }) as typeof fetch
    try {
      const headers: Record<string, string> = { 'content-type': 'application/json' }
      const login = await api.request('/api/login', { method: 'POST', headers, body: JSON.stringify({ passcode: 'friday-night' }) })
      headers.cookie = login.headers.get('set-cookie')!.split(';')[0]!
      const id = randomUUID(), events = [start(), ball(4), ball(1)]
      for (const p of ids) await api.request(`/api/players/${p}`, { method: 'PUT', headers, body: JSON.stringify(player(p)) })
      sent.length = 0
      const push = (from: number, list: Ev[]) => api.request(`/api/matches/${id}`, { method: 'PUT', headers, body: JSON.stringify({ deviceId: 'phone-one', createdAt: Date.now(), status: 'live', setup, from, previousId: from ? events[from - 1]!.id : null, events: list }) })
      const first = await (await push(0, events.slice(0, 2))).json() as { rev: number }
      const second = await (await push(2, events.slice(2))).json() as { rev: number }
      expect(second.rev).toBeGreaterThanOrEqual(first.rev)
      expect(sent).toHaveLength(2)
      expect(sent[1]).toMatchObject({ url: live.publish, auth: `Bearer ${live.secret}`, body: { type: 'match', from: 2, previousId: events[1]!.id, events: [{ id: events[2]!.id, runs: 1 }], match: { id, owner: 'phone-one', rev: second.rev } } })
      const health = await (await api.request('/api/health')).text()
      expect(health).toContain(live.socket)
      expect(health).not.toContain(live.secret)
      // A live server that is down never costs a ball.
      down = true
      const again = [ball(6)]
      events.push(...again as typeof events)
      expect((await push(3, again)).status).toBe(200)
    } finally { globalThis.fetch = real }
  })
})
