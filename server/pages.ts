/**
 * Plain HTML photo pages and the sitemap. The app itself is drawn by JavaScript from data on the device;
 * these pages give search engines, and shared links, one real address per photo.
 */
import { and, desc, eq, isNotNull } from 'drizzle-orm'
import type { Context, Hono } from 'hono'
import { html, raw } from 'hono/html'
import type { Db } from './app.js'
import * as t from './schema.js'
import { ABOUT, scriptJson, siteData } from './site.js'
import { idSchema } from './validation.js'

const MAX = 1000
const CACHE = 'public, max-age=0, s-maxage=300, stale-while-revalidate=600'
const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Dhaka' })
const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`)

type Photo = { id: string; photo: string; width: number; height: number; caption: string; matchId: string | null; createdAt: number; updatedAt: Date; setup: unknown }

function words(p: Photo) {
  const teams = (p.setup as { teams?: { name: string }[] } | null)?.teams
  const match = teams?.length === 2 ? `${teams[0]!.name} v ${teams[1]!.name}` : ''
  const about = `Choco Boyz cricket${match ? `, ${match}` : ''}, ${day(p.createdAt)}`
  return { title: p.caption || about, alt: p.caption ? `${p.caption} – ${about}` : about, about }
}

const CSS = `*{box-sizing:border-box}body{margin:0;background:#000;color:#fff8e1;font:16px/1.5 system-ui,sans-serif}a{color:#f5c542}
header,main,footer{max-width:1100px;margin:auto;padding:16px}header{display:flex;align-items:center;gap:12px}header a{display:flex;align-items:center;gap:10px;min-height:48px;font-weight:800;text-decoration:none}
h1{font-size:clamp(1.8rem,6vw,3.2rem);line-height:1.1;color:#f5c542;margin:12px 0;overflow-wrap:anywhere}h2{margin:40px 0 12px}p{color:#b9ae90}
ul{list-style:none;margin:20px 0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}li{border:1px solid #3a2f17;background:#0d0b07}
li img{display:block;width:100%;height:200px;object-fit:cover}li span,li a.t{display:block;padding:10px;overflow-wrap:anywhere}figure{margin:16px 0}figure img{display:block;max-width:100%;max-height:80vh;width:auto;height:auto}
.b{display:inline-block;padding:12px 20px;background:#ffd60a;color:#000;font-weight:800;text-decoration:none}`

export function addPages(app: Hono, db: Db | null, site: string) {
  const layout = (o: { path: string; title: string; text: string; image?: string; data?: unknown; index?: boolean }, body: unknown) => html`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${o.title}</title><meta name="description" content="${o.text}">
<meta name="robots" content="${o.index === false ? 'noindex' : 'index,follow,max-image-preview:large'}">
${o.index === false ? '' : html`<link rel="canonical" href="${site}${o.path}">`}
<meta property="og:site_name" content="Choco Boyz"><meta property="og:type" content="website"><meta property="og:title" content="${o.title}"><meta property="og:description" content="${o.text}">
<meta property="og:url" content="${site}${o.path}"><meta property="og:image" content="${o.image ?? `${site}/og.jpg`}"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#000000"><link rel="icon" href="/favicon.png"><style>${raw(CSS)}</style>
${o.data ? raw(`<script type="application/ld+json">${scriptJson(o.data)}</script>`) : ''}</head>
<body><header><a href="/"><img src="/brand/cb-sm.webp" alt="" width="46" height="46">Choco Boyz</a></header><main>${body}</main><footer><p>${ABOUT}</p></footer></body></html>`

  const page = async (c: Context, body: ReturnType<typeof layout>, status: 200 | 404 = 200) => {
    c.header('cache-control', status === 200 ? CACHE : 'no-store')
    return c.html(body, status)
  }
  const missing = (c: Context) => page(c, layout({ path: '/photos', title: 'Photo not found | Choco Boyz', text: ABOUT, index: false }, html`<h1>Photo not found</h1><p>It may have been deleted.</p><a class="b" href="/photos">All photos</a>`), 404)
  const columns = { id: t.moments.id, photo: t.moments.photo, width: t.moments.width, height: t.moments.height, caption: t.moments.caption, matchId: t.moments.matchId, createdAt: t.moments.createdAt, updatedAt: t.moments.updatedAt, setup: t.matches.setup }
  const matchOf = and(eq(t.matches.id, t.moments.matchId), eq(t.matches.deleted, false))
  const photos = async (): Promise<Photo[]> => db ? db.select(columns).from(t.moments).leftJoin(t.matches, matchOf).where(eq(t.moments.deleted, false)).orderBy(desc(t.moments.createdAt)).limit(MAX) : []
  const squad = async () => db ? db.select({ name: t.players.name, photo: t.players.photo }).from(t.players)
    .where(and(eq(t.players.deleted, false), eq(t.players.archived, false), isNotNull(t.players.photo))).orderBy(t.players.name).limit(MAX) : []

  app.get('/photos', async (c) => {
    const [list, people] = await Promise.all([photos(), squad()])
    return page(c, layout({ path: '/photos', title: 'Choco Boyz cricket photos', text: 'Photos from Choco Boyz Friday cricket: match moments and the squad.', image: list[0]?.photo, data: siteData(site) }, html`
<h1>Choco Boyz cricket photos</h1><p>Match moments from Friday cricket.</p>
${list.length ? '' : html`<p>No photos yet.</p>`}
<ul>${list.map((p) => { const w = words(p); return html`<li><a href="/photos/${p.id}"><img src="${p.photo}" alt="${w.alt}" width="${p.width}" height="${p.height}" loading="lazy"></a><a class="t" href="/photos/${p.id}">${w.title}</a></li>` })}</ul>
${people.length ? html`<h2>The squad</h2><ul>${people.map((p) => html`<li><img src="${p.photo}" alt="${p.name}, Choco Boyz cricket player" loading="lazy"><span>${p.name}</span></li>`)}</ul>` : ''}
<a class="b" href="/">Scores and rankings</a>`))
  })

  app.get('/photos/:id', async (c) => {
    const id = idSchema.safeParse(c.req.param('id'))
    if (!db || !id.success) return missing(c)
    const [p]: Photo[] = await db.select(columns).from(t.moments).leftJoin(t.matches, matchOf).where(and(eq(t.moments.id, id.data), eq(t.moments.deleted, false)))
    if (!p) return missing(c)
    const w = words(p)
    const data = { '@context': 'https://schema.org', '@type': 'ImageObject', contentUrl: p.photo, url: `${site}/photos/${p.id}`, name: w.title, caption: w.alt, width: p.width, height: p.height, uploadDate: new Date(p.createdAt).toISOString(), representativeOfPage: true, creditText: 'Choco Boyz', creator: { '@type': 'Organization', name: 'Choco Boyz', url: `${site}/` } }
    return page(c, layout({ path: `/photos/${p.id}`, title: `${w.title} | Choco Boyz`, text: w.alt, image: p.photo, data }, html`
<h1>${w.title}</h1><figure><img src="${p.photo}" alt="${w.alt}" width="${p.width}" height="${p.height}"><figcaption><p>${w.about}</p></figcaption></figure>
<p>${p.matchId && p.setup ? html`<a href="/match/${p.matchId}">See the match</a> · ` : ''}<a href="/photos">All photos</a></p>`))
  })

  app.get('/sitemap.xml', async (c) => {
    const [list, people] = await Promise.all([photos(), squad()])
    const image = (u: string) => `<image:image><image:loc>${xml(u)}</image:loc></image:image>`
    const urls = [
      `<url><loc>${site}/</loc></url>`,
      `<url><loc>${site}/photos</loc>${people.map((p) => image(p.photo!)).join('')}</url>`,
      ...list.map((p) => `<url><loc>${site}/photos/${p.id}</loc><lastmod>${new Date(p.createdAt).toISOString()}</lastmod>${image(p.photo)}</url>`),
    ]
    c.header('cache-control', CACHE)
    return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls.join('\n')}</urlset>`, 200, { 'content-type': 'application/xml; charset=utf-8' })
  })
}
