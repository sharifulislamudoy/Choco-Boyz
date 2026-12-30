/**
 * Short films for everybody who follows a match: what happened to the last ball, drawn as a pure function of time.
 * The ground is one long strip, in metres from the batter's stumps, and the camera travels along it with the ball.
 */
import { noise } from '../intro/blast'
import { ball, clamp, dust, lerp, loadPictures, outCubic, seg, shadow, smooth, speed, vignette } from '../intro/scene'
import { act, bladeOf, blend, type Cast, curve, duck, type Hand, handOf, player, type Pose, type Puppets, run, shade, type Signal, STAND, striker, umpire, walk, type Who } from './rig'

type Ctx = CanvasRenderingContext2D
export type LiveArt = Puppets & { stadium: HTMLImageElement }
const CAST: readonly Cast[] = ['man', 'side', 'field', 'umpire', 'duck']
export async function loadLiveArt(): Promise<LiveArt> {
  const p = await loadPictures([...CAST.map((n) => `rig3-${n}` as const), 'stadium'])
  return { stadium: p.stadium, ...(Object.fromEntries(CAST.map((n) => [n, { near: shade(p[`rig3-${n}`], 0), far: shade(p[`rig3-${n}`], 0.34) }])) as Puppets) }
}

export type How = 'bowled' | 'caught' | 'returned' | 'struck' | 'stumped' | 'run_out' | 'other'
export type Clip =
  | { kind: 'dot' | 'wide' | 'four' | 'six' }
  | { kind: 'runs'; runs: number }
  | { kind: 'out'; how: How; /** Out without a run: the duck walks instead of the batter. */ duck: boolean; /** Somebody comes in after this wicket. */ next?: boolean }

function stump(c: Ctx, x: number, y: number, tall: number, turn = 0) {
  const r = tall * 0.032
  c.save(); c.translate(x, y); c.rotate(turn)
  const g = c.createLinearGradient(-r, 0, r, 0); g.addColorStop(0, '#8a6328'); g.addColorStop(0.35, '#f6dc9f'); g.addColorStop(1, '#6b4818')
  c.fillStyle = g; c.beginPath(); c.roundRect(-r, -tall / 2, r * 2, tall, r); c.fill()
  c.restore()
}
/** `gone` is the time in seconds since the stumps were hit; `tall` is their height in pixels. */
function wicket(c: Ctx, x: number, y: number, tall: number, gone: number, way = 1) {
  const t = Math.max(0, gone), gap = tall * 0.155
  // The ends of broken stumps come to rest on the ground.
  const fly = (up: number) => { const land = (2 * up) / 5.2; const k = Math.min(t, land); return { k, land, lift: (up * k - 2.6 * k * k) * tall } }
  for (const i of [-1, 0, 1]) {
    const f = fly(i === 0 ? 2.5 : 1.7 + noise(i + 5) * 0.6)
    // Half turns end flat on the ground, a little askew.
    const turn = way * (Math.PI * (i === 0 ? 2.5 : 1.5) + i * 0.06) * f.k / f.land
    const low = Math.abs(Math.cos(turn)) * tall / 2
    stump(c, x + i * gap + way * (1.1 + i * 0.7) * f.k * tall, y - (t ? lerp(tall / 2, low, clamp(f.k * 3)) : tall / 2) - f.lift, tall, turn)
  }
  c.fillStyle = '#f0d592'
  for (const i of [-1, 1]) {
    const f = fly(3.7 + i * 0.4)
    c.save(); c.translate(x + (i * gap) / 2 + (way * 0.7 + i * 0.75) * f.k * tall, y - tall * 1.02 * (1 - f.k / f.land) - f.lift); c.rotate(f.k * 13 * i)
    c.fillRect(-gap * 0.47, -tall * 0.022, gap * 0.94, tall * 0.044); c.restore()
  }
}
function flash(c: Ctx, x: number, y: number, r: number, k: number, color = '255,236,190') {
  if (k <= 0 || k >= 1) return
  c.save(); c.globalCompositeOperation = 'lighter'
  const g = c.createRadialGradient(x, y, 0, x, y, r * (0.4 + k)); g.addColorStop(0, `rgba(${color},${0.95 * (1 - k)})`); g.addColorStop(0.3, `rgba(${color},${0.4 * (1 - k)})`); g.addColorStop(1, `rgba(${color},0)`)
  c.fillStyle = g; c.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3); c.restore()
}
const SPARKS = ['255,214,90', '178,107,255', '46,211,255', '255,120,60']
function firework(c: Ctx, x: number, y: number, r: number, t: number, seed: number) {
  if (t <= 0 || t >= 1.25) return
  c.save(); c.globalCompositeOperation = 'lighter'; c.lineCap = 'round'
  flash(c, x, y, r * 0.8, t / 0.3)
  const fade = 1 - seg(t, 0.55, 1.25)
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2 + noise(i + seed), v = 0.45 + noise(i * 3 + seed) * 0.6
    const at = (s: number) => { const d = (1 - Math.exp(-s * 3.6)) * r * v; return [x + Math.cos(a) * d, y + Math.sin(a) * d + s * s * r * 0.35] as const }
    const p = at(t), q = at(Math.max(0, t - 0.09))
    c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(p[0], p[1])
    c.lineWidth = r * 0.018 * (0.6 + noise(i + seed * 2)); c.strokeStyle = `rgba(${SPARKS[(i + seed) % 4]},${fade})`; c.stroke()
  }
  c.restore()
}

/* The strip of ground */
const CREASE = 1.22
const END = 11.4 // the bowler's stumps
const ROPE = 34
const WALL = 36.6
const SEAT = 38.6 // where a six comes down
/* The clock */
const RELEASE = 0.5
/** When bat and ball meet, or should have. */
export const HIT = 1.2
const NEVER = 1e6
const LAP = 1.75
const UMPIRE = 2
const EXIT = 2.8
const ENTER = 4.6

/** The films are drawn with the bowler on the right and shown the other way round, which makes everybody right-handed. Words are turned back. */
function readable(c: Ctx, x: number, write: () => void) { c.save(); c.translate(x, 0); c.scale(-1, 1); write(); c.restore() }
function mirrored(c: Ctx, w: number, shot: () => void) { c.save(); c.translate(w, 0); c.scale(-1, 1); shot(); c.restore() }
interface Cam { x: number; y: number; zoom: number }
interface View { c: Ctx; w: number; h: number; m: number; ground: number; horizon: number; cam: Cam; at: (x: number, y: number, s?: number) => [number, number] }
function view(c: Ctx, w: number, h: number, cam: Cam): View {
  const m = h * 0.3 * cam.zoom, ground = h * 0.87 + cam.y * m, horizon = h * 0.47 + cam.y * m
  return { c, w, h, m, ground, horizon, cam, at: (x, y, s = 1) => [w / 2 + (x - cam.x) * m * s, horizon + (ground - horizon) * s - y * m * s] }
}

/** Sky, stands and grass. The far picture moves slowly, the grass with the camera. */
function place(v: View, art: LiveArt) {
  const { c, w, h, m, horizon, cam, at } = v
  const k = (h * 0.62) / 427 * lerp(1, cam.zoom, 0.25), wide = 1350 * k, top = horizon - 427 * k
  if (top > 0) { c.fillStyle = '#090e19'; c.fillRect(0, 0, w, top + 2) }
  // Stars above the picture, moving a little with it.
  if (top > 0) { c.fillStyle = 'rgba(220,226,255,.55)'; for (let i = 0; i < 50; i++) { const x = (((noise(i) * w * 1.3 - cam.x * m * 0.03) % (w * 1.3)) + w * 1.3) % (w * 1.3), r = 0.5 + noise(i + 3) * 0.7; c.fillRect(x, top - noise(i + 9) * h * 1.6, r, r) } }
  const shift = w / 2 - cam.x * m * 0.05
  for (let i = Math.floor(-shift / wide); shift + i * wide < w; i++) {
    c.save(); c.translate(shift + (i + (i & 1 ? 1 : 0)) * wide, top); if (i & 1) c.scale(-1, 1)
    c.drawImage(art.stadium, 0, 0, 1350, 440, 0, 0, wide + 1, 440 * k); c.restore()
  }
  // The picture's upper edge melts into the sky.
  if (top + h * 0.2 > 0) { const g = c.createLinearGradient(0, top, 0, top + 34 * k); g.addColorStop(0, '#090e19'); g.addColorStop(1, 'rgba(9,14,25,0)'); c.fillStyle = g; c.fillRect(0, top, w, 34 * k) }
  if (horizon < h) {
    const g = c.createLinearGradient(0, horizon, 0, horizon + h * 0.53)
    g.addColorStop(0, '#7d9a2c'); g.addColorStop(0.25, '#5d8424'); g.addColorStop(0.7, '#416a1b'); g.addColorStop(1, '#2f5215')
    c.fillStyle = g; c.fillRect(0, horizon, w, h - horizon)
  }
  // Mown stripes, towards the vanishing point.
  const near = (h - horizon) / (v.ground - horizon) + 0.02, half = w / 2 / m / 0.1
  c.fillStyle = 'rgba(16,44,6,.2)'
  for (let i = Math.floor((cam.x - half) / 7); i * 7 < cam.x + half; i++) {
    const p = [at(i * 7, 0, 0.03), at(i * 7 + 3.5, 0, 0.03), at(i * 7 + 3.5, 0, near), at(i * 7, 0, near)]
    if (p[3]![0] > w * 1.6 && p[0]![0] > w) continue
    c.beginPath(); p.forEach((q, n) => (n ? c.lineTo(...q) : c.moveTo(...q))); c.fill()
  }
  // Tufts of grass make the travelling visible.
  const cell = 0.8, from = Math.floor((cam.x - w / m) / cell), to = (cam.x + w / m) / cell
  c.lineWidth = Math.max(0.7, m * 0.009); c.lineCap = 'round'
  for (const light of [0, 1]) {
    c.beginPath()
    for (let i = from; i < to; i++) for (let j = light; j < 6; j += 2) {
      const n = i * 7 + j * 131, s = 0.45 + ((j + noise(n + 3)) / 6) * (near - 0.45), [x, y] = at((i + noise(n)) * cell, 0, s), d = m * 0.035 * s
      if (x < -5 || x > w + 5) continue
      c.moveTo(x - d * 0.5, y); c.lineTo(x - d * 0.8, y - d); c.moveTo(x, y); c.lineTo(x + d * 0.2, y - d * 1.4); c.moveTo(x + d * 0.5, y); c.lineTo(x + d, y - d * 0.9)
    }
    c.strokeStyle = light ? 'rgba(190,220,90,.3)' : 'rgba(18,44,8,.42)'; c.stroke()
  }
}
function flat(v: View, x1: number, x2: number, s1: number, s2: number, color: string | CanvasGradient) {
  const { c, at } = v
  c.beginPath(); c.moveTo(...at(x1, 0, s1)); c.lineTo(...at(x2, 0, s1)); c.lineTo(...at(x2, 0, s2)); c.lineTo(...at(x1, 0, s2)); c.fillStyle = color; c.fill()
}
function pitch(v: View) {
  const { c, at, m, w } = v
  if (at(END + 2, 0)[0] < -m || at(-2, 0)[0] > w + m) return
  const g = c.createLinearGradient(0, at(0, 0, 0.84)[1], 0, at(0, 0, 1.2)[1]); g.addColorStop(0, '#c1a26a'); g.addColorStop(0.5, '#b08c55'); g.addColorStop(1, '#8f6d3f')
  flat(v, -1.9, END + 1.9, 0.83, 1.21, 'rgba(110,100,48,.5)'); flat(v, -1.7, END + 1.7, 0.85, 1.18, g)
  for (let i = 0; i < 90; i++) {
    const [x, y] = at(noise(i) * (END + 3) - 1.5, 0, 0.87 + noise(i + 40) * 0.29), r = (0.02 + noise(i + 9) * 0.06) * m
    if (x < -r || x > w + r) continue
    c.beginPath(); c.ellipse(x, y, r, r * 0.22, 0, 0, 7); c.fillStyle = noise(i + 5) < 0.55 ? 'rgba(66,44,20,.2)' : 'rgba(236,208,150,.2)'; c.fill()
  }
  for (const x of [0, CREASE, END - CREASE, END]) flat(v, x - 0.03, x + 0.03, 0.87, 1.16, 'rgba(250,246,232,.85)')
}
const SHIRTS = [[242, 181, 29], [235, 230, 215], [60, 62, 74], [186, 58, 44], [46, 104, 160], [70, 130, 80], [120, 78, 150], [38, 34, 30]] as const
const SKIN = [[214, 158, 112], [178, 122, 80], [140, 94, 62]] as const
/** Rope, boards and the crowd behind them. `joy` lets the people jump. */
function edge(v: View, art: LiveArt, joy: number, t: number) {
  const { c, at, m, w, h } = v
  if (at(ROPE - 4, 0)[0] > w + m) return
  const bow = (s: number) => ROPE - 0.045 * (2.2 / s - 2.2) ** 2
  flat(v, WALL, WALL + 30, 0.9, 1.4, 'rgba(10,20,4,.35)')
  // Crowd
  const [x, base] = at(WALL, 0, 0.96), high = m * 4.6, tile = high * 3.1
  if (x < w) {
    c.save(); c.beginPath(); c.rect(x, base - high - m, w - x + 9, high + m); c.clip()
    c.fillStyle = '#14100c'; c.fillRect(x, base - high, w - x + 9, high)
    for (let i = 0; x + i * tile < w; i++) c.drawImage(art.stadium, 495, 294, 360, 114, x + i * tile, base - high, tile + 1, high)
    c.restore()
    c.fillStyle = '#2a231a'; c.fillRect(x, base - high - m * 0.12, w - x + 9, m * 0.12)
    // Rows of people, the nearer the larger
    for (let row = 0; row < 3; row++) {
      const y0 = base - m * (2.1 - row * 0.62), step = m * (0.5 + row * 0.05), r = m * (0.13 + row * 0.015)
      const dim = 0.5 + row * 0.13
      for (let i = 0; x + i * step < w + step; i++) {
        const n = i * 5 + row * 57, jump = joy * Math.abs(Math.sin(t * 9 + noise(n) * 7)) * m * 0.17
        const px = x + (i + 0.4 + noise(n + 1) * 0.35) * step, py = y0 - jump - noise(n + 2) * m * 0.08
        if (px < x + r * 2) continue
        const tone = (rgb: readonly number[]) => `rgb(${rgb.map((q) => Math.round(q * dim)).join()})`
        const shirt = tone(SHIRTS[Math.floor(noise(n + 6) * SHIRTS.length)]!), skin = tone(SKIN[Math.floor(noise(n + 7) * SKIN.length)]!)
        const up = joy * (noise(n + 4) < 0.75 ? 1 : 0.2)
        c.lineCap = 'round'
        for (const q of [-1, 1]) {
          const ex = px + q * r * (1.9 + 0.3 * Math.sin(t * 8 + n)), ey = py + r * lerp(3.4, -1.9, up)
          c.strokeStyle = skin; c.lineWidth = r * 0.6; c.beginPath(); c.moveTo(px + q * r * 1.3, py + r * 1.5); c.lineTo(ex, ey); c.stroke()
        }
        c.fillStyle = shirt; c.beginPath(); c.roundRect(px - r * 1.7, py + r * 0.95, r * 3.4, Math.min(m * 0.95, base - m * 0.12 - py - r), r); c.fill()
        c.fillStyle = skin; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill()
        c.fillStyle = '#0c0806'; c.beginPath(); c.arc(px, py - r * 0.12, r * 1.02, Math.PI, 0); c.fill()
      }
    }
    // Boards
    const [bx, by] = at(WALL - 0.3, 0, 1), tall = m * 0.95
    c.fillStyle = '#0d0b07'; c.fillRect(bx, by - tall, w - bx + 9, tall)
    c.fillStyle = '#f2b51d'; c.fillRect(bx, by - tall, w - bx + 9, tall * 0.07); c.fillRect(bx, by - tall * 0.07, w - bx + 9, tall * 0.07)
    c.font = `850 ${tall * 0.62}px 'Big Shoulders Variable', Impact, sans-serif`; c.textBaseline = 'middle'; c.textAlign = 'left'
    const sign = c.measureText('CHOCO BOYZ').width + tall * 0.6
    for (let i = 0; bx + i * sign < w; i++) { c.fillStyle = i % 2 ? '#fff4d6' : '#f2b51d'; readable(c, bx + (i + 0.5) * sign, () => c.fillText('CHOCO BOYZ', -sign / 2 + tall * 0.3, by - tall * 0.48)) }
  }
  // Rope
  const near = Math.max(1.05, (h - v.horizon) / (v.ground - v.horizon) + 0.03)
  for (const [wide, lift, color] of [[0.17, -0.02, 'rgba(0,0,0,.35)'], [0.13, 0.05, '#e9e2cf'], [0.05, 0.085, '#ffffff']] as const) {
    c.beginPath()
    for (let i = 0; i <= 32; i++) { const s = lerp(0.12, near, (i / 32) ** 1.6), a = at(bow(s) - wide / 2, lift, s); if (i) c.lineTo(...a); else c.moveTo(...a) }
    for (let i = 32; i >= 0; i--) { const s = lerp(0.12, near, (i / 32) ** 1.6); c.lineTo(...at(bow(s) + wide / 2, lift, s)) }
    c.fillStyle = color; c.fill()
  }
}

interface Spot { x: number; y: number; s?: number }
const R = 0.075
function orb(v: View, p: Spot, spin: number) {
  const s = p.s ?? 1, [x, y] = v.at(p.x, p.y, s), [gx, gy] = v.at(p.x, 0, s), r = Math.max(2.6, R * v.m * s)
  shadow(v.c, gx, gy, r * 1.7 * (1 + p.y * 0.12), 0.5 / (1 + p.y * 0.35))
  ball(v.c, x, y - r * 0.6, r, spin)
}
/** Streak where the ball has just been. */
function tail(v: View, path: (t: number) => Spot, t: number, from: number, glow = 1) {
  const { c } = v, left: [number, number][] = [], right: [number, number][] = [], N = 14
  let head: [number, number] = [0, 0], end = head
  for (let i = 0; i <= N; i++) {
    const q = Math.max(from, t - i * 0.013), p = path(q), a = v.at(p.x, p.y, p.s), r = Math.max(2.6, R * v.m * (p.s ?? 1)); a[1] -= r * 0.6
    if (i) {
      const dx = a[0] - end[0], dy = a[1] - end[1], long = Math.hypot(dx, dy)
      if (long < 0.01) break
      const wide = r * 0.9 * (1 - i / (N + 1)); left.push([a[0] - (dy / long) * wide, a[1] + (dx / long) * wide]); right.push([a[0] + (dy / long) * wide, a[1] - (dx / long) * wide])
    } else head = a
    end = a
    if (q === from) break
  }
  if (left.length < 2 || glow <= 0) return
  const g = c.createLinearGradient(...head, ...end); g.addColorStop(0, `rgba(255,232,200,${0.6 * glow})`); g.addColorStop(1, 'rgba(255,232,200,0)')
  c.beginPath(); c.moveTo(...head); for (const p of left) c.lineTo(...p); for (const p of right.reverse()) c.lineTo(...p); c.closePath(); c.fillStyle = g; c.fill()
}
function bats(v: View, art: LiveArt, p: Pose, x: number, o: { s?: number; way?: number; look?: number } = {}) {
  const s = o.s ?? 1, [px, py] = v.at(x, 0, s), m = v.m * s
  if (px < -m * 1.6 || px > v.w + m * 1.6) return
  shadow(v.c, px, py, m * 0.66, 0.5)
  striker(v.c, art, p, { x: px, y: py, m, way: o.way }, o.look)
}
function man(v: View, art: LiveArt, who: Who, p: Pose, x: number, o: { s?: number; up?: number; way?: number; turn?: number; holds?: 'bat' | 'ball' | null } = {}) {
  const s = o.s ?? 1, [px, py] = v.at(x, o.up ?? 0, s), [, gy] = v.at(x, 0, s), m = v.m * s
  if (px < -m * 1.6 || px > v.w + m * 1.6) return
  shadow(v.c, px, gy, m * 0.62 * (1 - clamp(o.up ?? 0) * 0.4), 0.5)
  player(v.c, art, who, p, { x: px, y: py, m, way: o.way, turn: o.turn }, o.holds ?? null)
}

/* Movements of the batter. Times count from the hit. */
const GUARD: Pose = { hip: 0.86, lean: 0.17, nod: -0.02, f1x: -0.28, f1y: 0, f2x: 0.24, f2y: 0, h1x: 0.1, h1y: -0.55, h2x: 0, h2y: 0, bat: -2.36 }
/** Before that, the bat taps the ground behind the back foot. */
const MARK: Pose = { ...GUARD, h1x: 0.04, h1y: -0.56, bat: -0.42 }
const LIFT: Partial<Pose> = { hip: 0.87, lean: 0.08, f2x: 0.27, f2y: 0.08, h1x: -0.04, h1y: -0.3, bat: -2.62 }
const DOWN: Partial<Pose> = { hip: 0.82, lean: 0.12, f2x: 0.31, f2y: 0, h1x: -0.02, h1y: -0.38, bat: -1.15 }
const MEETS: Partial<Pose> = { hip: 0.81, lean: 0.15, nod: 0.08, h1x: 0.4, h1y: -0.44, bat: 0.12 }
const hit = act(GUARD, [[-0.62, {}], [-0.3, LIFT], [-0.1, DOWN], [0, MEETS], [0.1, { hip: 0.84, lean: 0.06, nod: 0, h1x: 0.44, h1y: -0.1, bat: 1.6 }], [0.26, { hip: 0.89, lean: -0.06, nod: -0.1, f1x: -0.24, f1y: 0.03, h1x: 0.3, h1y: 0.24, bat: 3.1 }], [0.6, { lean: -0.08, nod: -0.16, h1x: 0.16, h1y: 0.2, bat: 4 }], [1.2, { hip: 0.93, lean: 0, nod: -0.1, f1y: 0, h1x: 0.14, h1y: 0.02, bat: 3.4 }]])
const push = act(GUARD, [[-0.62, {}], [-0.3, { ...LIFT, bat: -1.5, h1y: -0.28 }], [-0.1, DOWN], [0, { ...MEETS, bat: 0.12 }], [0.18, { h1x: 0.38, h1y: -0.32, bat: 0.8 }], [0.5, { hip: 0.86, h1x: 0.3, bat: 0.4 }]])
const block = act(GUARD, [[-0.62, {}], [-0.3, { ...LIFT, bat: -1.2, h1y: -0.3 }], [-0.06, { ...DOWN, bat: -0.3, h1x: 0.2 }], [0, { ...MEETS, h1x: 0.42, bat: -0.1 }], [0.5, { bat: -0.18 }], [1, { ...GUARD }]])
const miss = act(GUARD, [[-0.62, {}], [-0.3, LIFT], [-0.04, DOWN], [0.08, MEETS], [0.2, { hip: 0.84, lean: 0.08, h1x: 0.42, h1y: -0.12, bat: 1.5 }], [0.4, { h1x: 0.34, h1y: -0.04, bat: 2 }], [0.95, { hip: 0.91, lean: 0.06, nod: 0.3, h1x: 0.1, h1y: -0.5, bat: 0.25 }]])
const leave = act(GUARD, [[-0.5, {}], [-0.2, { hip: 0.89, h1x: -0.08, h1y: -0.08, bat: -2.6 }], [0.4, { nod: 0.1 }], [0.9, GUARD]])
const heave = act(GUARD, [[-0.62, {}], [-0.3, LIFT], [-0.1, DOWN], [0, MEETS], [0.12, { hip: 0.86, lean: 0, h1x: 0.36, h1y: 0.08, bat: 2.4 }], [0.3, { lean: -0.12, nod: 0.05, h1x: -0.2, h1y: -0.3, bat: 5.2 }], [0.7, { h1x: -0.18, h1y: -0.36, bat: 5.5 }], [1.1, { hip: 0.92, lean: 0.04, nod: 0.3, h1x: 0.02, h1y: -0.5, bat: 6.1 }]])
const sad: Pose = { ...GUARD, hip: 0.93, lean: 0.05, nod: 0.36, f1x: -0.2, f2x: 0.2, h1x: 0.04, h1y: -0.5, bat: 0.05 }
/** Between batting and running the body turns: thin for a moment, then seen from the side. */
const TURN = 0.09
const STANCE = 1
const PADS = STANCE + 0.62

/* Movements of the others */
const bowl = act(run(0), [[-0.17, { hip: 0.9, lean: -0.12, nod: 0.05, f1x: 0.14, f1y: 0.34, f2x: -0.22, f2y: 0.06, h1x: -0.5, h1y: -0.28, h2x: 0.3, h2y: 0.6 }], [-0.07, { hip: 0.92, lean: -0.1, f1x: -0.12, f1y: 0.04, f2x: 0.52, f2y: 0.18, h1x: -0.5, h1y: 0.42, h2x: 0.5, h2y: 0.22 }], [0, { hip: 0.9, lean: 0.16, f1x: -0.36, f1y: 0.03, f2x: 0.45, f2y: 0, h1x: 0.12, h1y: 0.78, h2x: 0.12, h2y: -0.5 }], [0.12, { hip: 0.84, lean: 0.62, nod: -0.3, f1x: -0.42, f1y: 0.3, f2x: 0.2, h1x: 0.55, h1y: -0.1, h2x: -0.4, h2y: -0.2 }], [0.3, { hip: 0.82, lean: 0.55, f1x: 0.4, f1y: 0.08, f2x: -0.1, h1x: 0.1, h1y: -0.62, h2x: -0.3, h2y: -0.4 }], [0.55, { hip: 0.84, lean: 0.3, nod: -0.2, f1x: 0.22, f1y: 0, f2x: -0.24, h1x: 0.28, h1y: -0.42, h2x: 0.32, h2y: -0.38 }]])
const CROUCH: Pose = { ...STAND, hip: 0.72, lean: 0.5, nod: -0.4, f1x: -0.2, f2x: 0.24, h1x: 0.34, h1y: -0.4, h2x: 0.4, h2y: -0.38 }
const READY: Pose = { ...STAND, hip: 0.84, lean: 0.34, nod: -0.25, f1x: -0.22, f2x: 0.24, h1x: 0.32, h1y: -0.38, h2x: 0.36, h2y: -0.34 }
const SKY: Pose = { ...STAND, hip: 0.9, lean: -0.1, nod: -0.32, f1x: -0.2, f2x: 0.2, h1x: 0.2, h1y: 0.7, h2x: 0.25, h2y: 0.7 }
const HUG: Partial<Pose> = { hip: 0.78, lean: 0.28, nod: 0.12, h1x: 0.24, h1y: -0.2, h2x: 0.27, h2y: -0.14 }
const YELL: Partial<Pose> = { hip: 0.95, lean: -0.08, nod: -0.2, f1x: -0.14, f2x: 0.16, h1x: 0.16, h1y: 0.76, h2x: 0.36, h2y: -0.1 }
/** From catching the ball to shouting; 0 is the catch. */
const caught = act(SKY, [[0, {}], [0.2, HUG], [0.42, HUG], [0.66, YELL]])
const taken = act({ ...READY, h1x: 0.46, h1y: -0.06, h2x: 0.5, h2y: -0.02 }, [[0, {}], [0.16, HUG], [0.4, YELL]])
/** Jumping for joy. */
const hop = (t: number) => (t <= 0 ? 0 : Math.abs(Math.sin(t * 6.4)) * 0.3)
const gather = act(READY, [[-0.3, {}], [0, { hip: 0.56, lean: 1.12, nod: -0.5, f1x: -0.28, f2x: 0.3, h1x: 0.2, h1y: -0.6, h2x: 0.3, h2y: -0.56 }], [0.26, { hip: 0.88, lean: -0.14, nod: 0, f1x: -0.28, f2x: 0.42, f2y: 0.12, h1x: -0.5, h1y: 0.3, h2x: 0.56, h2y: 0.14 }], [0.4, { hip: 0.86, lean: 0.24, f2x: 0.5, f2y: 0, h1x: 0.38, h1y: 0.5, h2x: 0.1, h2y: -0.4 }], [0.6, { hip: 0.86, lean: 0.4, f1x: -0.3, f1y: 0.1, h1x: 0.4, h1y: -0.45, h2x: -0.2, h2y: -0.5 }], [0.9, READY]])
const THROW = 0.4
const DIVE: Pose = { ...STAND, hip: 0.32, lean: 1.38, nod: -0.55, f1x: -0.86, f1y: 0.16, f2x: -0.8, f2y: 0.3, h1x: 0.68, h1y: 0.02, h2x: 0.6, h2y: -0.14, bat: 1.45 }
/** Gloves, or hands, that sweep into the stumps. */
const smash = act({ ...READY, h1x: 0.5, h1y: -0.14, h2x: 0.52, h2y: -0.1 }, [[0, {}], [0.12, { hip: 0.8, lean: 0.3, h1x: 0.3, h1y: -0.2, h2x: 0.32, h2y: -0.16 }], [0.3, { hip: 0.72, lean: 0.62, f2x: 0.42, h1x: 0.6, h1y: -0.36, h2x: 0.6, h2y: -0.32 }], [0.5, { h1x: 0.62, h1y: -0.3 }], [0.85, { ...YELL }]])
const appeal = act(READY, [[0, {}], [0.3, { hip: 0.78, lean: -0.12, nod: -0.1, h1x: 0.42, h1y: 0.62, h2x: 0.36, h2y: 0.66 }], [0.9, {}]])

const LEFTWARDS = -1
const RUNUP = 13.2
const bowlerAt = (t: number) => (t < RELEASE - 0.17 ? RUNUP - (t / (RELEASE - 0.17)) * 2.15 : curve([[RELEASE - 0.17, RUNUP - 2.15], [RELEASE, 10.35], [RELEASE + 0.5, 9.75]], t))
const from: Spot = (() => { const p = handOf('fielder', bowl(0)); return { x: bowlerAt(RELEASE) - p[0], y: p[1] } })()
const meet: Spot = (() => { const p = bladeOf(hit(0)); return { x: STANCE + p[0] + 0.1, y: p[1] } })()
const palm = (who: Who, p: Pose, x: number, way: number): Spot => { const q = handOf(who, p); return { x: x + q[0] * way, y: q[1] } }

/* What happens to a ball that has been hit */
const PEAK = 1.75 // seconds in the air
const CATCH_X = 19
const hands = palm('fielder', SKY, CATCH_X, LEFTWARDS)
const PICK = 0.8
const PICK_X = 17.6
const ground = palm('fielder', gather(0), PICK_X, LEFTWARDS)
const toss = palm('fielder', gather(THROW), PICK_X, LEFTWARDS)
const TAKE_X = END + 0.62
const TAKE = 1.62
const BREAK = TAKE + 0.32
const grab = palm('fielder', smash(0), TAKE_X, 1)
const BACK = 0.42 // straight back to the bowler
const BACK_X = 9.75
const back = palm('fielder', taken(0), BACK_X, LEFTWARDS)
const KEEP_X = -0.86
const STUMPED = 0.62
const gloves = palm('keeper', smash(0), KEEP_X, 1)

const outOf = (x: Clip) => (x.kind === 'out' ? x.how : null)
/** The ball from the bowler's hand on. */
function flight(clip: Clip, t: number): Spot {
  const how = outOf(clip), pitchX = 4.2, bounce = lerp(RELEASE, HIT, 0.66)
  const target: Spot = how === 'bowled' ? { x: 1.5, y: 0.4 } : how === 'struck' ? { x: PADS, y: 0.36 } : how === 'stumped' ? { x: 2.9, y: 0.62 } : clip.kind === 'wide' ? { x: 1.5, y: 0.8, s: 1.25 } : meet
  const side = clip.kind === 'wide' ? 1 + 0.25 * seg(t, RELEASE, HIT) : 1
  if (t < bounce) { const k = seg(t, RELEASE, bounce); return { x: lerp(from.x, pitchX, k), y: Math.max(0.03, from.y + 0.25 * k - (from.y + 0.22) * k * k), s: side } }
  if (t < HIT) { const k = seg(t, bounce, HIT); return { x: lerp(pitchX, target.x, k), y: lerp(0.03, target.y, k) + 0.16 * Math.sin(k * Math.PI), s: side } }
  const d = t - HIT, fall = (k: number, y: number, bounces: number) => y * (1 - k) ** 1.5 * Math.abs(Math.cos(k * bounces * Math.PI)) + 0.03
  if (clip.kind === 'six') { const k = d / 1.9; return k < 1 ? { x: lerp(meet.x, SEAT, k), y: lerp(meet.y, 2.1, k) + 5.4 * 4 * k * (1 - k) } : { x: SEAT, y: 2.1 } }
  if (clip.kind === 'four') {
    const x = curve([[0, meet.x], [0.5, 16], [1.05, 28.2], [1.5, 35], [1.8, WALL - 0.5], [2.1, WALL - 0.9]], d)
    const hopIt = x > ROPE ? 0.2 * Math.abs(Math.sin(clamp((x - ROPE) / 2.4) * Math.PI)) : 0
    return { x, y: fall(clamp(d / 1.1), meet.y, 5.5) + hopIt }
  }
  if (how === 'caught') { const k = clamp(d / PEAK); return { x: lerp(meet.x, hands.x, k), y: lerp(meet.y, hands.y, k) + 4.3 * 4 * k * (1 - k) } }
  if (how === 'returned') { const k = clamp(d / BACK); return { x: lerp(meet.x, back.x, k), y: lerp(meet.y, back.y, k) + 0.3 * Math.sin(k * Math.PI) } }
  if (clip.kind === 'runs' || how === 'run_out') {
    if (d < PICK) { const k = 1 - (1 - d / PICK) ** 2; return { x: lerp(meet.x, ground.x, k), y: fall(k, meet.y, 4.5) } }
    if (d < PICK + THROW) return palm('fielder', gather(d - PICK), PICK_X, LEFTWARDS)
    const k = clamp((d - PICK - THROW) / (TAKE - PICK - THROW))
    return { x: lerp(toss.x, grab.x, k), y: lerp(toss.y, grab.y, k) + 0.5 * Math.sin(k * Math.PI) }
  }
  if (how === 'bowled') { const k = seg(d, 0, 0.07), j = clamp((d - 0.07) / 0.6); return { x: k < 1 ? lerp(1.5, 0.05, k) : -outCubic(j) * 2.2, y: k < 1 ? lerp(0.4, 0.45, k) : 0.03 + 0.45 * (1 - j) * Math.abs(Math.cos(j * 5)) } }
  if (how === 'stumped') { const k = clamp(d / 0.3); return { x: lerp(2.9, gloves.x, k), y: lerp(0.62, gloves.y, k) } }
  if (clip.kind === 'wide') { const k = clamp(d / 0.36), g = palm('keeper', WIDE_TAKE, -3.2, 1); return { x: lerp(1.5, g.x, k), y: lerp(0.8, g.y, k), s: 1.25 } }
  if (how === 'struck') { const k = outCubic(clamp(d / 0.6)); return { x: lerp(PADS, STANCE + 1.4, k), y: fall(k, 0.36, 2.5) } }
  const k = outCubic(clamp(d / 0.9)); return { x: lerp(meet.x, how === 'other' ? 6 : 3.4, k), y: fall(k, meet.y, 3.5) }
}
const WIDE_TAKE: Pose = { ...READY, lean: 0.55, hip: 0.8, f2x: 0.4, h1x: 0.55, h1y: -0.05, h2x: 0.57, h2y: 0 }

/** The part of the film with the ball in it. */
const PLAY = (x: Clip): number => {
  if (x.kind === 'six') return HIT + 3.1
  if (x.kind === 'four') return HIT + 2.7
  if (x.kind === 'runs') return HIT + PICK + THROW + 0.12
  if (x.kind === 'wide') return HIT + 1
  if (x.kind !== 'out') return HIT + 1.25
  const long: Record<How, number> = { bowled: 2.3, caught: PEAK + 1.6, returned: BACK + 1.5, struck: 1.9, stumped: STUMPED + 1.3, run_out: BREAK + 1.2, other: 1.8 }
  return HIT + long[x.how]
}
const laps = (x: Clip) => (x.kind === 'runs' ? clamp(x.runs, 1, 4) : 0)
const runTime = (x: Clip) => (laps(x) ? laps(x) * LAP + 0.45 : 0)
const signalled = (x: Clip) => x.kind === 'six' || x.kind === 'four' || x.kind === 'wide' || x.kind === 'out'
/** Films one after the other: the ball, the running, the umpire, the way back. */
function parts(x: Clip) {
  const play = PLAY(x), ran = play + runTime(x), sign = ran + (signalled(x) ? UMPIRE : 0)
  const exit = sign + (x.kind === 'out' ? EXIT : 0)
  return { play, ran, sign, exit, end: exit + (x.kind === 'out' && x.next ? ENTER : 0) }
}
export const lengthOf = (x: Clip) => parts(x).end
/** When the next batter walks in, if one does. */
export const entersAt = (x: Clip) => (x.kind === 'out' && x.next ? parts(x).exit : null)
/** The moment everybody can see what the ball was worth. */
export function tellAt(x: Clip): number {
  if (x.kind === 'six') return HIT + 1.55
  if (x.kind === 'four') return HIT + 1.42
  if (x.kind === 'out') return HIT + { bowled: 0.2, caught: PEAK + 0.1, returned: BACK + 0.1, struck: 0.3, stumped: STUMPED + 0.05, run_out: BREAK + 0.05, other: 0.35 }[x.how]
  return HIT + 0.25
}

/** After the stumps go down, the film slows for a moment. */
const slow = (t: number, at: number, long = 0.55, rate = 0.3) => (t < at ? t : t < at + long ? at + (t - at) * rate : t - long * (1 - rate))

function shotPlay(c: Ctx, art: LiveArt, w: number, h: number, real: number, clip: Clip) {
  const how = outOf(clip)
  const t = how === 'bowled' ? slow(real, HIT + 0.09, 0.9) : how === 'run_out' ? slow(real, HIT + BREAK + 0.02) : how === 'stumped' ? slow(real, HIT + STUMPED + 0.02) : real
  const d = t - HIT, path = (s: number) => flight(clip, s)
  // The camera looks at where the ball is on average around now, which keeps it calm.
  let x = 0, y = 0
  const high = clip.kind === 'six' || how === 'caught', late = high ? 0.2 * smooth(seg(d, 0, 0.3)) * (1 - smooth(seg(d, 0.6, 1.1))) : 0.1 * smooth(seg(d, 0, 0.3))
  for (let i = -3; i <= 4; i++) { const p = path(Math.min(Math.max(RELEASE, t + i * 0.05 - late), Math.max(HIT, t))); x += p.x / 8; y += path(Math.max(HIT, t + i * 0.03)).y / 8 }
  const far = clip.kind === 'six' || clip.kind === 'four' || how === 'caught' || how === 'run_out' || clip.kind === 'runs'
  const near = how === 'bowled' ? 0.9 : how === 'stumped' ? 0.9 : clip.kind === 'wide' ? 0 : 1.75
  const start = lerp(curve([[0, RUNUP - 2.6], [RELEASE, 9.6]], t), Math.max(near, x + 0.3), smooth(seg(t, RELEASE - 0.1, RELEASE + 0.28)))
  const after = !far && how !== 'returned' ? lerp(start, near, smooth(seg(d, -0.25, 0.25))) : start
  const cam: Cam = { x: clip.kind === 'wide' ? lerp(after, -1.4, smooth(seg(d, -0.1, 0.45))) : after, y: 0, zoom: 1 }
  if (clip.kind === 'six') { cam.zoom = curve([[0, 1], [0.7, 0.5], [1.4, 0.5], [2.1, 0.84], [3.1, 0.9]], d); cam.x += 1.4 * smooth(seg(d, 0.2, 0.9)); cam.x = Math.min(cam.x, 36.4) }
  if (clip.kind === 'four') { cam.zoom = 1 - 0.14 * smooth(seg(d, 0.1, 0.8)); cam.x = Math.min(cam.x + 0.8 * seg(d, 0.2, 1), 34.9) }
  if (how === 'caught') { cam.x += 1.2 * smooth(seg(d, 0.2, 0.7)) * (1 - smooth(seg(d, 1.2, PEAK))); cam.zoom = curve([[0, 1], [0.65, 0.54], [1.2, 0.56], [PEAK, 1.02], [PEAK + 0.9, 1.12]], d) }
  if (how === 'run_out') { cam.x = lerp(cam.x, END - 0.9, smooth(seg(d, PICK + THROW + 0.08, TAKE))); cam.zoom = curve([[PICK + THROW, 1], [TAKE, 0.92], [BREAK + 0.2, 1.04]], d) }
  // A high ball stays in the picture, the ground too for as long as possible.
  if (high) cam.y = Math.max(0, y + 0.1 - 0.72 / (0.3 * cam.zoom)) * smooth(seg(d, 0, 0.2))
  if (how === 'struck') cam.x = lerp(cam.x, 8.2, smooth(seg(d, 0.35, 0.8))) // the bowler asks the umpire
  if (how === 'bowled') cam.zoom = 1 + 0.18 * smooth(seg(d, 0, 0.3))
  if (how === 'stumped') cam.zoom = 1 + 0.12 * smooth(seg(d, 0.2, 0.7))
  const v = view(c, w, h, cam)
  const joy = clip.kind === 'six' ? seg(d, 1.3, 1.75) : clip.kind === 'four' ? seg(d, 1.2, 1.7) : 0
  place(v, art); pitch(v); edge(v, art, joy, t)

  // Stumps at both ends
  const falls = how === 'bowled' ? 0.07 : how === 'stumped' ? STUMPED : how === 'other' ? 0.27 : NEVER
  const stumps = (sx: number, gone: number, way: number) => {
    const [px, py] = v.at(sx, 0)
    if (px < -v.m * 3 || px > w + v.m * 3) return
    shadow(c, px, py, 0.3 * v.m, 0.35); wicket(c, px, py, 0.72 * v.m, gone, way)
    flash(c, px, py - 0.45 * v.m, 0.9 * v.m, seg(gone, 0, 0.16))
  }
  stumps(0, d - falls, how === 'stumped' ? 1 : -1)
  stumps(END, how === 'run_out' ? d - BREAK : -1, LEFTWARDS)

  // Keeper
  if (how === 'stumped') man(v, art, 'keeper', d < 0 ? blend(CROUCH, smash(0), smooth(seg(d, -0.3, 0.1))) : smash(d - 0.3), KEEP_X, { up: hop(d - 1.1) * 0.5 })
  else if (clip.kind === 'wide') man(v, art, 'keeper', blend(CROUCH, d < 0.36 ? WIDE_TAKE : blend(WIDE_TAKE, READY, smooth(seg(d, 0.4, 0.8))), smooth(seg(d, -0.2, 0.3))), -3.2, { s: 1 + 0.25 * smooth(seg(d, -0.35, 0.25)) })
  else man(v, art, 'keeper', blend(CROUCH, READY, smooth(seg(d, -0.2, 0.2))), -3.2)

  // Bowler
  {
    const b = t - RELEASE, bx = bowlerAt(t)
    let p = b < -0.17 ? run((RUNUP - bx) * 1.02 + 0.3) : blend(run((RUNUP - bx) * 1.02 + 0.3), bowl(b), smooth(seg(b, -0.17, -0.1)))
    let up = b > -0.17 && b < -0.05 ? Math.sin(seg(b, -0.17, -0.05) * Math.PI) * 0.1 : 0, holds: 'ball' | null = b < 0 ? 'ball' : null, at = bx, way = LEFTWARDS
    if (how === 'returned') { p = d < BACK ? blend(p, taken(0), smooth(seg(d, 0.05, BACK - 0.05))) : taken(d - BACK); if (d >= BACK) { holds = 'ball'; up = hop(d - BACK - 0.4) } }
    if (how === 'struck') p = d > 0.4 ? blend(p, appeal(d - 0.4), smooth(seg(d, 0.4, 0.55))) : p
    if (how === 'run_out') {
      // Back to the stumps to wait for the throw, then round and down with the bails.
      const k = seg(d, 0.1, 1.15); at = lerp(bx, TAKE_X, smooth(k)); way = d < 0.05 ? -1 : lerp(-1, 1, smooth(seg(d, 0.05, 0.2)))
      if (d >= TAKE) way = lerp(1, -1, smooth(seg(d, TAKE + 0.08, TAKE + 0.2)))
      p = d < 1 ? blend(p, run(at * 1.2), smooth(seg(d, 0.05, 0.25))) : READY
      if (d >= 1) p = blend(run(at * 1.2), smash(0), smooth(seg(d, 1, 1.2)))
      if (d >= TAKE) { p = smash(d - TAKE); holds = 'ball'; up = hop(d - TAKE - 0.95) }
    }
    man(v, art, 'fielder', p, at, { way, up, holds })
  }

  // Batter
  const stroke = clip.kind === 'six' || clip.kind === 'four' || how === 'caught' || how === 'returned' ? hit : clip.kind === 'runs' || how === 'run_out' ? push : how === 'bowled' || how === 'stumped' || how === 'struck' ? miss : how === 'other' ? heave : clip.kind === 'wide' ? leave : block
  let pose = stroke(how === 'bowled' || how === 'struck' ? d - 0.05 : d), root = STANCE, up = 0
  if (how === 'stumped') { root = STANCE + 1.15 * smooth(seg(d, -0.55, -0.12)); const step = seg(d, -0.55, -0.1); pose = { ...pose, f1x: pose.f1x + 0.3 * Math.sin(Math.PI * step), f1y: 0.07 * Math.sin(Math.PI * step) } }
  let batting = true, look = 1, thin = 1
  if (clip.kind === 'runs' || how === 'run_out') {
    const go = Math.max(0, d - 0.2), gone = how === 'run_out' ? curve([[0, 0], [0.35, 1], [1.35, 6.1], [BREAK - 0.2, 7.35], [BREAK + 0.15, 7.7]], go) : (go * go * 6) / (go + 0.5)
    root = STANCE + gone; 
    batting = go < TURN; thin = batting ? 1 - 0.55 * (go / TURN) : lerp(0.5, 1, seg(go, TURN, TURN * 2))
    if (!batting) pose = run(gone + 0.3, true)
    if (how === 'run_out') { const k = smooth(seg(d, BREAK - 0.38, BREAK - 0.1)); pose = blend(pose, DIVE, k); up = 0.16 * Math.sin(Math.PI * seg(d, BREAK - 0.38, BREAK - 0.02)) }
    // The partner comes the other way.
    man(v, art, 'batter', run(gone + 0.9, true), END - 1.5 - gone, { s: 0.9, way: LEFTWARDS, holds: 'bat' })
  }
  if (how === 'caught' || how === 'returned') pose = blend(pose, sad, smooth(seg(d, 1.3, 1.8)))
  // Bowled: a look back at what is left of the stumps.
  if (how === 'bowled') look = lerp(1, -1, smooth(seg(d, 0.95, 1.15)))
  if (batting) bats(v, art, pose, root, { way: thin, look })
  else man(v, art, 'batter', pose, root, { holds: 'bat', up, way: thin })
  if (how === 'run_out') { const [px, py] = v.at(root + 0.2, 0); dust(c, px, py, v.m * 0.9, seg(d, BREAK - 0.12, BREAK + 0.45)) }

  // The one who goes for the ball
  let hidden = d >= 0 && ((how === 'caught' && d >= PEAK) || (how === 'returned' && d >= BACK) || (how === 'run_out' && d >= TAKE))
  if (how === 'caught') {
    const k = seg(d, 0.35, PEAK - 0.22), fx = lerp(CATCH_X + 4.6, CATCH_X, smooth(k)), e = d - PEAK
    const p = e >= 0 ? caught(e) : blend(k > 0 ? run((CATCH_X + 4.6 - fx) + 0.4) : READY, SKY, smooth(seg(d, PEAK - 0.62, PEAK - 0.12)))
    man(v, art, 'fielder', p, fx, { way: LEFTWARDS, holds: e >= 0 ? 'ball' : null, up: hop(e - 0.62) })
    flash(c, ...v.at(hands.x, hands.y), v.m * 0.8, seg(e, 0, 0.25))
  }
  if (clip.kind === 'runs' || how === 'run_out') {
    const fx = curve([[0, PICK_X + 2.4], [PICK - 0.15, PICK_X]], d), e = d - PICK
    man(v, art, 'fielder', blend(run(PICK_X + 2.4 - fx + 0.3), gather(e), smooth(seg(d, PICK - 0.34, PICK - 0.08))), fx, { way: LEFTWARDS, holds: e >= 0 && e < THROW ? 'ball' : null })
    if (e >= 0 && e < THROW) hidden = true
  }
  if (clip.kind === 'four') {
    // Runs along with the ball, dives, and is just too late.
    const go = curve([[0.1, 24.6], [0.45, 25.6], [1.12, 30.6], [1.4, 32.6], [1.75, 33.1]], d), k = smooth(seg(d, 1.0, 1.22))
    man(v, art, 'fielder', d < 0.1 ? READY : blend(run(go - 24.6), { ...DIVE, h1x: 0.7, h1y: -0.05 }, k), go, { s: 0.94, up: 0.22 * Math.sin(Math.PI * seg(d, 1.0, 1.32)) })
    const [px, py] = v.at(go + 0.4, 0, 0.95); dust(c, px, py, v.m * 0.9, seg(d, 1.28, 1.8))
  }
  if (clip.kind === 'six') man(v, art, 'fielder', blend(run(d * 4.4 + 0.2), { ...STAND, nod: -0.4, h1x: 0.1, h1y: -0.62, h2x: 0.12, h2y: -0.6 }, smooth(seg(d, 1.1, 1.4))), curve([[0.2, 27.5], [1.35, 32.7]], d))

  // Ball
  if (t >= RELEASE && !hidden && !(how === 'stumped' && d > 0.3) && !(clip.kind === 'wide' && d > 0.36) && !(clip.kind === 'six' && d > 1.9)) {
    const quick = d < 0 || clip.kind === 'six' || clip.kind === 'four' || how === 'caught' ? 1 : 0.6
    tail(v, path, t, d < 0 ? RELEASE : HIT, quick * (clip.kind === 'four' ? 1 - seg(d, 1.2, 1.7) : 1))
    orb(v, path(t), -t * 11 * (d > 0 ? -1 : 1))
  }
  // In the gloves
  if (how === 'stumped' && d > 0.3 || clip.kind === 'wide' && d > 0.36) {
    const wide = clip.kind === 'wide', g = wide ? palm('keeper', d < 0.4 ? WIDE_TAKE : blend(WIDE_TAKE, READY, smooth(seg(d, 0.4, 0.8))), -3.2, 1) : palm('keeper', smash(d - 0.3), KEEP_X, 1), [bx, by] = v.at(g.x, g.y + (wide ? 0 : hop(d - 1.1) * 0.5), wide ? 1.25 : 1)
    ball(c, bx + v.m * 0.05, by, R * v.m, 0.6)
  }
  { const p = v.at(4.2, 0.03, clip.kind === 'wide' ? 1.16 : 1); dust(c, p[0], p[1], 0.4 * v.m, seg(t, lerp(RELEASE, HIT, 0.66), HIT + 0.2)) }
  const touched = !(how === 'bowled' || how === 'stumped' || clip.kind === 'wide'), strong = stroke === hit
  if (touched) flash(c, ...v.at(how === 'struck' ? PADS : meet.x, how === 'struck' ? 0.36 : meet.y), v.m * (strong ? 1.1 : 0.55), seg(d, 0, strong ? 0.26 : 0.16))
  if (clip.kind === 'six' || clip.kind === 'four') speed(c, w, h, w * 0.5, h * 0.55, t, 0.5 * seg(d, 0, 0.05) * (1 - seg(d, 0.25, 0.6)))

  // Joy
  if (clip.kind === 'six') {
    flash(c, ...v.at(SEAT, 2.1), v.m * 1.8, seg(d, 1.86, 2.2))
    const r = Math.min(w, h) * 0.42
    ;[[0.24, 0.24, 1.62], [0.74, 0.18, 1.85], [0.48, 0.12, 2.1], [0.9, 0.34, 2.3], [0.1, 0.36, 2.4]].forEach(([px, py, s], i) => firework(c, w * px!, h * py!, r * (0.8 + noise(i) * 0.4), d - s!, i))
  }
  if (clip.kind === 'four') [[0.2, 0.22, 1.5], [0.8, 0.2, 1.7], [0.5, 0.12, 1.95]].forEach(([px, py, s], i) => firework(c, w * px!, h * py!, Math.min(w, h) * 0.32, d - s!, i + 7))
  vignette(c, w, h, w / 2, h * 0.5)
}

/** Both batters cross as often as they really ran; the camera runs along. */
function shotRun(c: Ctx, art: LiveArt, w: number, h: number, t: number, clip: Clip) {
  const n = laps(clip), a = CREASE - 0.25, b = END - CREASE + 0.25, long = b - a
  const lap = Math.min(n - 1, Math.floor(t / LAP)), k = Math.min(1, t / LAP - lap)
  // Off quickly, a full sprint, and a last stretch of the bat into the crease.
  const go = curve([[0, 0], [0.22, 0.14], [0.8, 0.86], [1, 1]], k), right = lap % 2 === 0, over = lap === n - 1
  const x = right ? lerp(a, b, go) : lerp(b, a, go), other = a + b - x
  const lead = curve([[0, 0], [n * LAP, 0]], t) + (right ? 1 : -1) * 0.55 * Math.sin(Math.PI * k)
  const v = view(c, w, h, { x: clamp(x + lead, 1.7, END - 1.7), y: 0, zoom: 1.02 })
  place(v, art); pitch(v); edge(v, art, 0, t)
  const stumps = (sx: number) => { const [px, py] = v.at(sx, 0, 0.96); shadow(c, px, py, 0.3 * v.m, 0.35); wicket(c, px, py, 0.7 * v.m, -1) }
  stumps(0); stumps(END)
  const slide = smooth(seg(k, 0.78, 0.94)) * (1 - smooth(seg(k, over ? 1.2 : 0.97, over ? 1.3 : 1)))
  const reachOut: Pose = { ...run(long * go + 0.3, true), hip: 0.74, lean: 0.72, nod: -0.4, h1x: 0.55, h1y: -0.42, bat: 1.05 }
  const rest = over ? smooth(seg(t, n * LAP + 0.02, n * LAP + 0.35)) : 0
  const p = blend(blend(run(long * go + 0.3, true), reachOut, slide), { ...STAND, lean: 0.14, nod: -0.1, bat: 0.2 }, rest)
  // Turning takes the first moment of every further run.
  const way = (lap ? lerp(-1, 1, smooth(seg(k, 0, 0.09))) : 1) * (right ? 1 : -1)
  man(v, art, 'batter', p, other, { s: 0.88, way: -way, holds: 'bat' })
  man(v, art, 'batter', p, x, { s: 1.04, way, holds: 'bat' })
  for (const [px, s, dir] of [[other, 0.88, -1], [x, 1.04, 1]] as const) { const q = v.at(px - dir * (right ? 1 : -1) * 0.35, 0, s); dust(c, q[0], q[1], 0.42 * v.m * s, k < 0.95 ? ((long * go) / 1.25) % 1 : 1) }
  vignette(c, w, h, w / 2, h * 0.5)
}

const LOOSE: Hand = { curl: [0.26, 0.32, 0.36, 0.4], thumb: 0.3, spread: 0.3, turn: 1.15 }
const POINT: Hand = { curl: [0.02, 0.96, 1, 1], thumb: 1, spread: 0, turn: 0.12 }
const SPREAD: Hand = { curl: [0.05, 0.08, 0.1, 0.13], thumb: 0.05, spread: 1, turn: 0.45 }
const WAVE: Hand = { curl: [0.1, 0.13, 0.15, 0.17], thumb: 0.15, spread: 0.45, turn: 0.7 }
const turnTo = (a: Hand, b: Hand, k: number): Hand => ({ curl: a.curl.map((q, i) => lerp(q, b.curl[i]!, k)) as unknown as Hand['curl'], thumb: lerp(a.thumb, b.thumb, k), spread: lerp(a.spread, b.spread, k), turn: lerp(a.turn, b.turn, k) })
/** The umpire has the last word. */
function shotUmpire(c: Ctx, art: LiveArt, w: number, h: number, t: number, clip: Clip) {
  const kind = clip.kind === 'out' ? 'out' : clip.kind as 'four' | 'six' | 'wide', push = smooth(clamp(t / UMPIRE))
  const v = view(c, w, h, { x: 5.7 + push * 0.12, y: 0.16, zoom: 1.5 + push * 0.12 })
  place(v, art)
  c.fillStyle = 'rgba(4,6,12,.34)'; c.fillRect(0, 0, w, h)
  const word = { out: 'OUT', four: 'FOUR', six: 'SIX', wide: 'WIDE' }[kind], color = { out: '#ff4a3d', four: '#2ed3ff', six: '#b26bff', wide: '#ffb52e' }[kind]
  const face = (px: number) => { c.font = `850 ${px}px 'Big Shoulders Variable', Impact, sans-serif`; c.letterSpacing = `${px * 0.06}px` }
  const show = smooth(seg(t, 0.42, 0.7))
  c.save(); face(100); const f = Math.min(h * 0.9, (w * 94) / c.measureText(word).width); c.restore()
  c.save(); c.globalAlpha = show * 0.95; c.translate(w / 2, h * 0.52); c.scale(lerp(1.35, 1, show), lerp(1.35, 1, show))
  face(f); c.textAlign = 'center'; c.textBaseline = 'middle'
  c.fillStyle = color; c.fillText(word, f * 0.03, f * 0.04); c.restore()

  const up = kind === 'out' ? curve([[0.28, 0], [0.5, 1.5], [0.72, 3.2], [0.86, 3.1], [2, 3.12]], t) : 0
  const wave = Math.sin((t - 0.35) * 8.2), on = smooth(seg(t, 0.2, 0.45)) * (1 - smooth(seg(t, 1.72, 1.95)))
  const breath = Math.sin(t * 3) * 0.015
  const s: Signal = { left: 0.06 + breath, leftFore: 0, right: 0.06 + breath, rightFore: 0, leftHand: LOOSE, rightHand: LOOSE, nod: Math.sin(t * 3) }
  if (kind === 'out') { s.left = 0.06 + up * 0.985; s.leftFore = 1.1 * Math.sin(Math.PI * seg(t, 0.28, 0.72)); s.leftHand = turnTo(LOOSE, POINT, smooth(seg(t, 0.3, 0.62))) }
  if (kind === 'six') { const k = curve([[0.22, 0], [0.62, 1.04], [0.8, 0.98], [2, 1]], t); s.left = s.right = 0.06 + k * 2.86; s.leftFore = s.rightFore = 0.8 * Math.sin(Math.PI * seg(t, 0.22, 0.66)) + 0.05 * Math.sin(t * 9); s.leftHand = s.rightHand = turnTo(LOOSE, POINT, smooth(seg(t, 0.26, 0.6))) }
  if (kind === 'wide') { const k = curve([[0.22, 0], [0.56, 1.05], [0.74, 0.98], [2, 1]], t); s.left = s.right = 0.06 + k * 1.5; s.leftFore = s.rightFore = 0.35 * Math.sin(Math.PI * seg(t, 0.22, 0.6)); s.leftHand = s.rightHand = turnTo(LOOSE, SPREAD, smooth(seg(t, 0.24, 0.6))) }
  if (kind === 'four') { s.left = 0.06 + on * (0.42 + wave * 0.92); s.leftFore = on * (0.12 + Math.sin((t - 0.35) * 8.2 - 0.7) * 0.42); s.leftHand = turnTo(LOOSE, { ...WAVE, curl: WAVE.curl.map((q, i) => q + 0.1 * Math.sin((t - 0.35) * 8.2 - 1.4 - i * 0.2)) as unknown as Hand['curl'] }, on) }
  const tall = h * 1.1 * (1 + push * 0.04), foot = h * 1.455
  umpire(c, art, w / 2, foot, tall, s)
  vignette(c, w, h, w / 2, h * 0.5)
}

/** The long way back: head down with the bat, or the duck. */
function shotExit(c: Ctx, art: LiveArt, w: number, h: number, t: number, clip: Extract<Clip, { kind: 'out' }>) {
  const broken = clip.how === 'bowled' || clip.how === 'stumped' || clip.how === 'other'
  const v = view(c, w, h, { x: 1.3 + t * 0.35, y: 0, zoom: 1.05 })
  place(v, art); pitch(v)
  { const [px, py] = v.at(0, 0, 0.94); shadow(c, px, py, 0.3 * v.m, 0.35); wicket(c, px, py, 0.7 * v.m, broken ? 9 : -1) }
  if (clip.duck) {
    const size = h * 0.56, gone = t * h * 0.36, x = w * 0.2 + gone, y = v.at(0, 0, 1.06)[1]
    shadow(c, x, y, size * 0.36, 0.5)
    duck(c, art, x, y, size, gone)
    for (const [from, word] of [[0.35, 'Quack!'], [1.75, 'Quack…']] as const) {
      const a = seg(t, from, from + 0.12) * (1 - seg(t, from + 0.85, from + 1))
      if (a <= 0) continue
      const bx = x + size * 0.02, by = y - size * 1.13, f = h * 0.075
      c.save(); c.globalAlpha = a; c.font = `850 ${f}px 'Big Shoulders Variable', Impact, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'
      const bw = c.measureText(word).width + f
      c.fillStyle = '#fff8e1'; c.beginPath(); c.roundRect(bx - bw / 2, by - f * 0.8, bw, f * 1.6, f * 0.45); c.fill()
      c.beginPath(); c.moveTo(bx + f * 0.1, by + f * 0.7); c.lineTo(bx + f * 0.7, by + f * 0.7); c.lineTo(bx + f * 0.6, by + f * 1.25); c.fill()
      c.fillStyle = '#17130b'; readable(c, bx, () => c.fillText(word, 0, by + f * 0.05)); c.restore()
    }
  } else man(v, art, 'batter', walk(t * 1.15), 0.95 + t * 1.15, { s: 1.06, holds: 'bat' })
  c.fillStyle = 'rgba(30,0,0,.14)'; c.fillRect(0, 0, w, h)
  vignette(c, w, h, w / 2, h * 0.5)
}

const WAIT: Cam = { x: 1.6, y: 0, zoom: 1.12 }
function crease(c: Ctx, art: LiveArt, w: number, h: number, cam: Cam) {
  const v = view(c, w, h, cam)
  place(v, art); pitch(v)
  const [px, py] = v.at(0, 0); shadow(c, px, py, 0.3 * v.m, 0.35); wicket(c, px, py, 0.72 * v.m, -1)
  return v
}
const guard = (tap: number, breath = 0): Pose => ({ ...GUARD, hip: GUARD.hip + breath * 0.006 - tap * 0.012, lean: GUARD.lean + breath * 0.012, h1y: GUARD.h1y + tap * 0.03 + breath * 0.004, bat: GUARD.bat - tap * 0.22 })
const taps = (t: number, at: number) => Math.sin(Math.PI * seg(t, at, at + 0.25)) + Math.sin(Math.PI * seg(t, at + 0.35, at + 0.6))
/** Between two balls: the batter waits with the bat up, and swings it a little. */
function shotWait(c: Ctx, art: LiveArt, w: number, h: number, t: number) {
  const v = crease(c, art, w, h, WAIT)
  bats(v, art, { ...guard(taps(t % 3.4, 1.9), Math.sin(t * 2.1)), nod: GUARD.nod - 0.05 * Math.sin(t * 0.9) }, STANCE)
  vignette(c, w, h, w / 2, h * 0.5)
}
const ARRIVES = 3
/** The next batter walks to the crease, turns side-on and takes guard. Ends exactly where the waiting begins. */
function shotEnter(c: Ctx, art: LiveArt, w: number, h: number, t: number) {
  const from = 6.7, go = curve([[0, 0], [ARRIVES * 0.8, 0.86], [ARRIVES, 1]], t), x = lerp(from, STANCE, go)
  const near = smooth(seg(t, 0.4, ARRIVES + 0.3))
  const v = crease(c, art, w, h, { x: lerp(4.1, WAIT.x, near), y: 0, zoom: lerp(1.02, WAIT.zoom, near) })
  const turn = (t - ARRIVES) / (TURN * 1.6)
  if (turn < 0) {
    const gone = from - x, p = walk(gone)
    // Head up, looking around the field, and a stop with the feet together.
    man(v, art, 'batter', blend({ ...p, lean: 0.05, nod: -0.04 + 0.07 * Math.sin(t * 2.2) }, { ...STAND, bat: 0.05 }, smooth(seg(t, ARRIVES - 0.35, ARRIVES))), x, { way: LEFTWARDS * lerp(1, 0.5, seg(turn, -1, 0)), holds: 'bat' })
  } else {
    const d = t - ARRIVES, tall: Pose = { ...GUARD, hip: 0.95, lean: 0, nod: 0, f1x: -0.15, f2x: 0.15, h1y: -0.52, bat: -0.1 }
    const k = taps(d, 0.5), mark: Pose = { ...MARK, h1y: MARK.h1y + k * 0.03, bat: MARK.bat - k * 0.28 }
    bats(v, art, blend(blend(tall, mark, smooth(seg(d, 0.1, 0.5))), GUARD, smooth(seg(d, 1.15, 1.55))), STANCE, { way: lerp(0.45, 1, clamp(turn)) })
  }
  vignette(c, w, h, w / 2, h * 0.5)
}

/** Seconds a wipe needs to cover the picture, and again to clear it. */
export const WIPE = 0.26
/** Two shots are joined by a slanted band in club colours that covers the picture exactly at the cut. */
function wipe(c: Ctx, w: number, h: number, k: number) {
  if (Math.abs(k) >= 1) return
  const lean = h * 0.35, wide = w + lean * 2 + h * 0.5, x = -lean + k * (wide + lean)
  const band = (from: number, to: number, color: string) => { c.beginPath(); c.moveTo(from + lean, 0); c.lineTo(to + lean, 0); c.lineTo(to, h); c.lineTo(from, h); c.fillStyle = color; c.fill() }
  band(x - h * 0.25, x + wide - h * 0.25, '#0d0b07')
  band(x - h * 0.25, x - h * 0.17, '#f2b51d'); band(x + wide - h * 0.33, x + wide - h * 0.25, '#f2b51d')
}

/** Without a clip the batter waits for the next ball. A clip starts at -WIPE and is over at its length + WIPE. */
export function drawLive(c: Ctx, art: LiveArt, w: number, h: number, clip: Clip | null, t = 0) {
  c.clearRect(0, 0, w, h)
  if (!clip) return mirrored(c, w, () => shotWait(c, art, w, h, t))
  const p = parts(clip)
  if (t < 0 || t >= p.end) { mirrored(c, w, () => shotWait(c, art, w, h, t - p.end)); if (t >= 0 && entersAt(clip) !== null) return; return wipe(c, w, h, (t < 0 ? t : t - p.end) / WIPE) }
  const shock = clip.kind === 'six' || clip.kind === 'four' ? HIT : clip.kind === 'out' && clip.how === 'bowled' ? HIT + 0.07 : NEVER
  const jolt = t < shock || t > shock + 0.4 ? 0 : (1 - (t - shock) / 0.4) ** 2 * h * 0.014
  c.save()
  if (jolt) { c.translate(w / 2 + Math.sin(t * 71) * jolt, h / 2 + Math.cos(t * 59) * jolt); const near = 1 + (jolt / h) * 3; c.scale(near, near); c.translate(-w / 2, -h / 2) }
  if (t < p.play) mirrored(c, w, () => shotPlay(c, art, w, h, t, clip))
  else if (t < p.ran) mirrored(c, w, () => shotRun(c, art, w, h, t - p.play, clip))
  else if (t < p.sign) shotUmpire(c, art, w, h, t - p.ran, clip)
  else if (clip.kind === 'out' && t < p.exit) mirrored(c, w, () => shotExit(c, art, w, h, t - p.sign, clip))
  else mirrored(c, w, () => shotEnter(c, art, w, h, t - p.exit))
  c.restore()
  for (const cut of new Set([0, p.play, p.ran, p.sign, p.exit, ...(p.end > p.exit ? [] : [p.end])])) wipe(c, w, h, (t - cut) / WIPE)
}
