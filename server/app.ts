import { and, asc, count, eq, gte, inArray, sql } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { type Context, Hono, type MiddlewareHandler } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import type { z } from 'zod'
import { checkPasscode, createSession, fingerprint, SESSION_SECONDS, validSession } from './auth.js'
import type { LiveConfig } from './config.js'
import { addPages } from './pages.js'
import { type CloudinaryConfig, readImage, removePhoto, uploadPhoto } from './photos.js'
import * as t from './schema.js'
import { siteUrl } from './site.js'
import { sendTelegram, type TelegramConfig } from './telegram.js'
import * as v from './validation.js'

export type Db = PgDatabase<PgQueryResultHKT, typeof t>
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export interface AppConfig {
  db: Db | null
  passcodeHash: string | undefined
  sessionSecret: string | undefined
  cloudinary: CloudinaryConfig | null
  /** False only for local development on http. */
  secureCookies: boolean
  /** Public address used in the sitemap and photo pages. */
  site?: string
  upload?: typeof uploadPhoto
  remove?: typeof removePhoto
  live?: LiveConfig | null
  /** Gets a message about every visit. */
  telegram?: TelegramConfig | null
  notify?: typeof sendTelegram
}

const COOKIE = 'cb_session'
// CUBOT is a brand of phones.
const ROBOT = /(?<!cu)bot|crawl|spider|slurp|preview|lighthouse|headless|facebookexternalhit/i
const LIVE_WINDOW = 12 * 60 * 60 * 1000

export function createApp(cfg: AppConfig) {
  const root = new Hono()
  // Shares its router with `root`, so the photo pages sit outside /api.
  const app = root.basePath('/api')
  const ready = !!(cfg.db && cfg.passcodeHash && cfg.sessionSecret && cfg.sessionSecret.length >= 32)
  const db = cfg.db as Db
  addPages(root, ready ? db : null, cfg.site ?? siteUrl())
  const secret = cfg.sessionSecret ?? ''
  const hash = cfg.passcodeHash ?? ''

  const loggedIn = (c: Context) => ready && validSession(getCookie(c, COOKIE), secret, hash)
  const needLogin: MiddlewareHandler = async (c, next) => (loggedIn(c) ? next() : c.json({ error: 'login_required' }, 401))
  const needDb: MiddlewareHandler = async (c, next) => (ready ? next() : c.json({ error: 'not_configured' }, 501))

  async function parse<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
    const r = schema.safeParse(await c.req.json().catch(() => null))
    if (!r.success) {
      throw new HTTPException(400, { res: Response.json({ error: 'invalid', issues: r.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`) }, { status: 400 }) })
    }
    return r.data
  }
  function param(c: Context): string {
    const r = v.idSchema.safeParse(c.req.param('id'))
    if (!r.success) throw new HTTPException(400, { message: 'Bad ID' })
    return r.data
  }

  /** Counts in the database, because serverless instances do not share memory. */
  async function limited(c: Context, name: string, max: number, seconds: number): Promise<boolean> {
    const ip = c.req.header('x-real-ip') ?? c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'
    const key = `${name}:${fingerprint(ip, secret)}`
    const reset = sql`now() + make_interval(secs => ${seconds})`
    const [row] = await db.insert(t.rateLimits).values({ key, count: 1, resetAt: reset as unknown as Date })
      .onConflictDoUpdate({
        target: t.rateLimits.key,
        set: {
          count: sql`case when ${t.rateLimits.resetAt} < now() then 1 else ${t.rateLimits.count} + 1 end`,
          resetAt: sql`case when ${t.rateLimits.resetAt} < now() then excluded.reset_at else ${t.rateLimits.resetAt} end`,
        },
      }).returning({ count: t.rateLimits.count })
    return (row?.count ?? 0) > max
  }

  /** Tells every open phone at once. The database is already right, so a live server that is down only means a delay. */
  async function broadcast(message: object) {
    if (!cfg.live) return
    try {
      const res = await fetch(cfg.live.publish, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.live.secret}` },
        body: JSON.stringify(message), signal: AbortSignal.timeout(2000),
      })
      if (!res.ok) console.error('Live server refused the update:', res.status)
    } catch (e) { console.error('Live server not reached:', (e as Error).message) }
  }

  async function withEvents(rows: (typeof t.matches.$inferSelect)[], q: Db | Tx = db) {
    if (!rows.length) return []
    const events = await q.select().from(t.matchEvents).where(inArray(t.matchEvents.matchId, rows.map((r) => r.id))).orderBy(asc(t.matchEvents.seq))
    const by = new Map<string, unknown[]>()
    for (const e of events) {
      const list = by.get(e.matchId) ?? []
      list.push({ ...(e.body as object), id: e.id })
      by.set(e.matchId, list)
    }
    return rows.map(({ updatedAt, ...m }) => ({ ...m, rev: updatedAt.getTime(), events: by.get(m.id) ?? [] }))
  }

  app.use('*', bodyLimit({ maxSize: 3_500_000 }))
  app.use('*', async (c, next) => {
    await next()
    if (!c.res.headers.has('cache-control')) c.res.headers.set('cache-control', 'no-store')
  })
  // Cookies are SameSite=Strict; this also refuses cross-site writes from older browsers.
  app.use('*', async (c, next) => {
    const site = c.req.header('sec-fetch-site')
    if (c.req.method !== 'GET' && site && site !== 'same-origin' && site !== 'none') return c.json({ error: 'cross_site' }, 403)
    return next()
  })
  app.onError((e, c) => {
    if (e instanceof HTTPException) return e.getResponse()
    console.error(e)
    return c.json({ error: 'server_error' }, 500)
  })
  app.notFound((c) => c.json({ error: 'not_found' }, 404))

  app.get('/health', (c) => c.json({ database: ready, photos: ready && !!cfg.cloudinary, loggedIn: loggedIn(c), live: cfg.live?.socket ?? null, telegram: !!cfg.telegram }))

  /** Counts every time the site is opened, repeat visits included, and returns the total. */
  app.post('/visits', needDb, async (c) => {
    const { page } = await parse(c, v.visitSchema)
    if (ROBOT.test(c.req.header('user-agent') ?? '') || await limited(c, 'visits', 30, 60)) {
      const [row] = await db.select({ count: t.counters.count }).from(t.counters).where(eq(t.counters.key, 'visits'))
      return c.json({ count: row?.count ?? 0 })
    }
    const [row] = await db.insert(t.counters).values({ key: 'visits', count: 1 })
      .onConflictDoUpdate({ target: t.counters.key, set: { count: sql`${t.counters.count} + 1` } }).returning({ count: t.counters.count })
    const total = row!.count
    if (cfg.telegram) {
      const time = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })
      await (cfg.notify ?? sendTelegram)(cfg.telegram, `🏏 Someone is visiting Choco Boyz\n\nPage: ${page === '/' ? 'Home' : page}\nTime: ${time} (Dhaka)\nTotal visits: ${total.toLocaleString('en-US')}`)
    }
    return c.json({ count: total })
  })

  app.post('/login', needDb, async (c) => {
    if (await limited(c, 'login', 10, 900)) return c.json({ error: 'slow_down' }, 429)
    const { passcode } = await parse(c, v.loginSchema)
    if (!checkPasscode(passcode, hash)) return c.json({ error: 'wrong_passcode' }, 401)
    setCookie(c, COOKIE, createSession(secret, hash), { httpOnly: true, secure: cfg.secureCookies, sameSite: 'Strict', path: '/', maxAge: SESSION_SECONDS })
    return c.json({ ok: true })
  })
  app.post('/logout', (c) => { deleteCookie(c, COOKIE, { path: '/', secure: cfg.secureCookies }); return c.json({ ok: true }) })

  app.get('/bootstrap', needDb, async (c) => {
    const since = Number(c.req.query('since') ?? 0)
    // A small overlap catches writes that were still committing during the last request.
    const from = new Date(Number.isFinite(since) ? Math.max(0, since - 15_000) : 0)
    const [clock] = await db.select({ now: sql<string>`floor(extract(epoch from clock_timestamp()) * 1000)` }).from(sql`(select 1) as one`)
    const [players, teamNames, settings, matches, moments] = await Promise.all([
      db.select().from(t.players).where(gte(t.players.updatedAt, from)),
      db.select().from(t.teamNames).where(gte(t.teamNames.updatedAt, from)),
      db.select().from(t.settings).where(gte(t.settings.updatedAt, from)),
      db.select().from(t.matches).where(gte(t.matches.updatedAt, from)),
      db.select().from(t.moments).where(gte(t.moments.updatedAt, from)),
    ])
    const likes = moments.length
      ? await db.select({ id: t.momentLikes.momentId, n: count() }).from(t.momentLikes).where(inArray(t.momentLikes.momentId, moments.map((m) => m.id))).groupBy(t.momentLikes.momentId)
      : []
    const n = new Map(likes.map((l) => [l.id, l.n]))
    const strip = <T extends { updatedAt: Date }>({ updatedAt: _u, ...rest }: T) => rest
    return c.json({
      now: Number(clock!.now), players: players.map(strip), teamNames: teamNames.map(strip), settings: settings.map(strip),
      matches: await withEvents(matches), moments: moments.map((m) => ({ ...strip(m), likes: n.get(m.id) ?? 0 })),
    })
  })

  app.get('/live', needDb, async (c) => {
    const rows = await db.select().from(t.matches)
      .where(and(eq(t.matches.status, 'live'), eq(t.matches.deleted, false), gte(t.matches.createdAt, Date.now() - LIVE_WINDOW)))
    // Shared by all viewers through Vercel's edge cache, so many phones cost one query.
    c.header('cache-control', 'public, max-age=0, s-maxage=3, stale-while-revalidate=5')
    return c.json({ matches: await withEvents(rows) })
  })

  const now = sql`clock_timestamp()`

  app.put('/players/:id', needDb, needLogin, async (c) => {
    const p = await parse(c, v.playerSchema)
    if (p.id !== param(c)) return c.json({ error: 'invalid' }, 400)
    if (p.deleted) {
      const [used] = await db.select({ n: count() }).from(t.matchPlayers).where(eq(t.matchPlayers.playerId, p.id))
      if (used!.n > 0) Object.assign(p, { deleted: false, archived: true })
    }
    await db.insert(t.players).values(p).onConflictDoUpdate({ target: t.players.id, set: { ...p, updatedAt: now } })
    await broadcast({ type: 'changed' })
    return c.json({ ok: true })
  })

  app.put('/team-names', needDb, needLogin, async (c) => {
    const n = await parse(c, v.teamNameSchema)
    await db.insert(t.teamNames).values(n).onConflictDoUpdate({ target: t.teamNames.id, set: { ...n, updatedAt: now } })
    return c.json({ ok: true })
  })

  app.put('/settings/:key', needDb, needLogin, async (c) => {
    if (c.req.param('key') !== 'houseRules') return c.json({ error: 'not_found' }, 404)
    const { value } = await parse(c, v.settingSchema)
    await db.insert(t.settings).values({ key: 'houseRules', value }).onConflictDoUpdate({ target: t.settings.key, set: { value, updatedAt: now } })
    return c.json({ ok: true })
  })

  app.put('/matches/:id', needDb, needLogin, async (c) => {
    const id = param(c)
    const m = await parse(c, v.matchSchema)
    let sent: object | null = null
    const res = await db.transaction(async (tx) => {
      const values = { id, createdAt: m.createdAt, status: m.status, setup: m.setup, owner: m.deviceId }
      await tx.insert(t.matches).values(values).onConflictDoNothing()
      const [row] = await tx.select().from(t.matches).where(eq(t.matches.id, id)).for('update')
      // Deleted for everyone: a phone that was still offline may not bring it back.
      if (row!.deleted) return c.json({ error: 'deleted' }, 410)
      if (row!.owner !== m.deviceId) return c.json({ error: 'locked', match: (await withEvents([row!], tx))[0] }, 423)
      if (m.from > 0) {
        const [prev] = await tx.select({ id: t.matchEvents.id }).from(t.matchEvents).where(and(eq(t.matchEvents.matchId, id), eq(t.matchEvents.seq, m.from - 1)))
        if (prev?.id !== m.previousId) return c.json({ error: 'resend_all' }, 409)
      }
      // Replacing the tail makes a repeated request harmless and also covers undo and edits.
      await tx.delete(t.matchEvents).where(and(eq(t.matchEvents.matchId, id), gte(t.matchEvents.seq, m.from)))
      if (m.events.length) await tx.insert(t.matchEvents).values(m.events.map(({ id: eventId, ...body }, i) => ({ matchId: id, seq: m.from + i, id: eventId, body })))
      await tx.insert(t.matchPlayers).values(m.setup.teams.flatMap((team, i) => [...new Set(team.players)].map((playerId) => ({ matchId: id, playerId, team: i })))).onConflictDoNothing()
      const [saved] = await tx.update(t.matches).set({ status: m.status, setup: m.setup, updatedAt: now }).where(eq(t.matches.id, id)).returning({ at: t.matches.updatedAt })
      const rev = saved!.at.getTime()
      sent = { type: 'match', match: { id, createdAt: row!.createdAt, status: m.status, setup: m.setup, owner: m.deviceId, rev }, from: m.from, previousId: m.previousId, events: m.events }
      return c.json({ owner: m.deviceId, rev })
    })
    if (sent) await broadcast(sent)
    return res
  })

  app.post('/matches/:id/lock', needDb, needLogin, async (c) => {
    const id = param(c)
    const { deviceId } = await parse(c, v.lockSchema)
    const [row] = await db.update(t.matches).set({ owner: deviceId, updatedAt: now }).where(and(eq(t.matches.id, id), eq(t.matches.deleted, false))).returning()
    if (!row) return c.json({ error: 'not_found' }, 404)
    const match = (await withEvents([row]))[0]!
    const { events, deleted: _d, ...rest } = match
    await broadcast({ type: 'match', match: rest, from: events.length, previousId: (events.at(-1) as { id: string } | undefined)?.id ?? null, events: [] })
    return c.json({ match })
  })

  app.delete('/matches/:id', needDb, needLogin, async (c) => {
    const id = param(c)
    // Only the bare IDs stay behind, marked as deleted, so that every phone learns to drop its own copy.
    const photos = await db.transaction(async (tx) => {
      const [row] = await tx.update(t.matches).set({ deleted: true, status: 'finished', setup: {}, updatedAt: now }).where(eq(t.matches.id, id)).returning({ id: t.matches.id })
      if (!row) return null
      await tx.delete(t.matchEvents).where(eq(t.matchEvents.matchId, id))
      await tx.delete(t.matchPlayers).where(eq(t.matchPlayers.matchId, id))
      const mine = await tx.update(t.moments).set({ deleted: true, caption: '', updatedAt: now }).where(eq(t.moments.matchId, id)).returning({ id: t.moments.id, photo: t.moments.photo })
      if (mine.length) await tx.delete(t.momentLikes).where(inArray(t.momentLikes.momentId, mine.map((m) => m.id)))
      return mine
    })
    if (!photos) return c.json({ error: 'not_found' }, 404)
    await broadcast({ type: 'deleted', id })
    const results = await Promise.allSettled(photos.map(async (p) => {
      if (cfg.cloudinary) await (cfg.remove ?? removePhoto)(cfg.cloudinary, p.photo)
      // The link to the match goes last: until then a repeated request finds the picture again.
      await db.update(t.moments).set({ photo: '', matchId: null, updatedAt: now }).where(eq(t.moments.id, p.id))
    }))
    const failed = results.filter((r) => r.status === 'rejected')
    failed.forEach((r) => console.error('Photo not removed yet', r.reason))
    return c.json({ ok: true, photosLeft: failed.length })
  })

  app.post('/photos', needDb, needLogin, async (c) => {
    if (!cfg.cloudinary) return c.json({ error: 'photos_not_configured' }, 503)
    if (await limited(c, 'photos', 200, 3600)) return c.json({ error: 'slow_down' }, 429)
    const { id, kind, data } = await parse(c, v.photoSchema)
    if (!readImage(data)) return c.json({ error: 'not_an_image' }, 415)
    return c.json({ url: await (cfg.upload ?? uploadPhoto)(cfg.cloudinary, kind, id, data) })
  })

  app.put('/moments/:id', needDb, needLogin, async (c) => {
    const m = await parse(c, v.momentSchema)
    if (m.id !== param(c)) return c.json({ error: 'invalid' }, 400)
    if (m.matchId) {
      const [match] = await db.select({ id: t.matches.id }).from(t.matches).where(and(eq(t.matches.id, m.matchId), eq(t.matches.deleted, false)))
      if (!match) m.matchId = null
    }
    await db.insert(t.moments).values(m).onConflictDoUpdate({ target: t.moments.id, set: { ...m, updatedAt: now }, setWhere: eq(t.moments.deleted, false) })
    await broadcast({ type: 'changed' })
    return c.json({ ok: true })
  })

  app.post('/likes', needDb, async (c) => {
    if (await limited(c, 'likes', 40, 60)) return c.json({ error: 'slow_down' }, 429)
    const { likes } = await parse(c, v.likesSchema)
    const ids = [...new Set(likes.map((l) => l.momentId))]
    const known = new Set((await db.select({ id: t.moments.id }).from(t.moments).where(and(inArray(t.moments.id, ids), eq(t.moments.deleted, false)))).map((m) => m.id))
    const good = likes.filter((l) => known.has(l.momentId))
    const counts: Record<string, number> = {}
    if (good.length) {
      const live = [...known]
      await db.insert(t.momentLikes).values(good).onConflictDoNothing()
      await db.update(t.moments).set({ updatedAt: now }).where(inArray(t.moments.id, live))
      for (const r of await db.select({ id: t.momentLikes.momentId, n: count() }).from(t.momentLikes).where(inArray(t.momentLikes.momentId, live)).groupBy(t.momentLikes.momentId)) counts[r.id] = r.n
    }
    // Likes for photos that no longer exist are accepted too, so devices stop resending them.
    return c.json({ counts, accepted: likes.map((l) => l.id) })
  })

  return app
}
