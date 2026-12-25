/** Short clips for everybody who follows a match: what happened to the last ball, drawn as a pure function of time. */
import { noise } from '../intro/blast'
import { type Art as FilmArt, ball, clamp, dust, figure, lerp, loadPictures, MEET, METRE, outCubic, seg, shadow, smooth, soil, speed, stadium, vignette } from '../intro/scene'

type Ctx = CanvasRenderingContext2D
type Strip = 'batter-run' | 'batter-walk' | 'duck'
export type LiveArt = Pick<FilmArt, 'stance' | 'contact' | 'follow' | 'stadium'> & Record<Strip, HTMLImageElement>
export const loadLiveArt = (): Promise<LiveArt> => loadPictures(['stance', 'contact', 'follow', 'stadium', 'batter-run', 'batter-walk', 'duck'])

export type How = 'bowled' | 'caught' | 'returned' | 'struck' | 'stumped' | 'run_out' | 'other'
export type Clip =
  | { kind: 'dot' | 'wide' | 'four' | 'six' }
  | { kind: 'runs'; runs: number }
  | { kind: 'out'; how: How; /** Out without a run: the duck walks instead of the batter. */ duck: boolean }

const BOUNCE = 0.36
/** When bat and ball meet, or should have. */
export const HIT = 0.62
const LAP = 0.95
const NEVER = 1e6
const front = (x: Clip) => (x.kind === 'six' ? 3.3 : x.kind === 'four' ? 2.7 : x.kind === 'runs' || (x.kind === 'out' && x.how === 'run_out') ? 1.15 : x.kind === 'out' ? 2.05 : 1.7)
const laps = (x: Clip) => (x.kind === 'runs' ? clamp(x.runs, 1, 4) : x.kind === 'out' && x.how === 'run_out' ? 1 : 0)
const runTime = (x: Clip) => (laps(x) ? laps(x) * LAP + (x.kind === 'out' ? 0.75 : 0.35) : 0)
const EXIT = 3.6
export const lengthOf = (x: Clip) => front(x) + runTime(x) + (x.kind === 'out' ? EXIT : 0)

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
function trail(c: Ctx, at: (s: number) => readonly [number, number, number], t: number, from: number) {
  c.save(); c.globalCompositeOperation = 'lighter'
  for (let i = 1; i < 16; i++) {
    const s = t - i * 0.013
    if (s < from) break
    const [x, y, r] = at(s)
    c.beginPath(); c.arc(x, y, r * (1 - i / 18), 0, 7); c.fillStyle = `rgba(255,190,110,${0.2 * (1 - i / 16)})`; c.fill()
  }
  c.restore()
}

/** From the bowler's end: the ball arrives and is played, or not. */
function shotFront(c: Ctx, art: LiveArt, w: number, h: number, t: number, clip: Clip | null) {
  const horizon = h * 0.4, px = Math.min(h * 0.4, w * 0.42), eye = 1.12
  const stand = 19.1, f = px * 3.3, cam = stand - 3.3, mid = w * 0.47
  const at = (x: number, y: number, z: number): [number, number, number] => { const s = f / Math.max(0.05, z - cam); return [mid + x * s, horizon + (eye - y) * s, s] }
  stadium(c, art, w, h, horizon, 1.25)
  const quad = (x1: number, x2: number, z1: number, z2: number, color: string | CanvasGradient) => {
    const a = at(x1, 0, z1), b = at(x2, 0, z1), d = at(x2, 0, z2), e = at(x1, 0, z2)
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.lineTo(e[0], e[1]); c.fillStyle = color; c.fill()
  }
  quad(-1.72, 1.72, cam + 0.35, 21.9, 'rgba(110,100,48,.55)')
  quad(-1.6, 1.6, cam + 0.35, 21.7, soil(c, horizon, h))
  for (let i = 0; i < 60; i++) {
    const [x, y, s] = at(noise(i + 50) * 3 - 1.5, 0, 17.4 + noise(i) * 4), r = (0.02 + noise(i + 9) * 0.06) * s
    c.beginPath(); c.ellipse(x, y, r, r * 0.22, 0, 0, 7); c.fillStyle = noise(i + 5) < 0.55 ? 'rgba(66,44,20,.2)' : 'rgba(236,208,150,.15)'; c.fill()
  }
  const chalk = 'rgba(250,246,232,.9)'
  quad(-1.55, 1.55, 18.02, 18.09, chalk); quad(-1.32, 1.32, 19.75, 19.82, chalk)

  const out = clip?.kind === 'out' ? clip.how : null
  const missed = out === 'bowled' || out === 'stumped' || clip?.kind === 'wide'
  const breaks = out === 'bowled' ? HIT + 0.05 : out === 'stumped' ? HIT + 0.42 : out === 'other' ? HIT + 0.12 : NEVER
  const at2 = 0.6
  const [sx, sy, ss] = at(at2, 0, 19.8)
  shadow(c, sx, sy, 0.3 * ss, 0.35)
  wicket(c, sx, sy, 0.71 * ss, t - breaks)
  flash(c, sx, sy - 0.4 * ss, 0.8 * ss, seg(t, breaks, breaks + 0.3))

  const [ox, oy, os] = at(-MEET[0] / METRE, 0, stand), u = os / METRE
  shadow(c, ox - 50 * u, oy + 4 * u, 190 * u, 0.6)
  const big = clip?.kind === 'six' || clip?.kind === 'four' || out === 'caught'
  const load = clip ? smooth(seg(t, 0.2, 0.46)) : 0, swing = clip && clip.kind !== 'wide' ? smooth(seg(t, 0.48, 0.57)) : 0
  const through = big || clip?.kind === 'runs' || out === 'run_out' ? smooth(seg(t, HIT + 0.01, HIT + 0.1)) : 0
  if (swing < 0.5) figure(c, art, 'stance', { x: ox - 7 * load * u, y: oy, u, turn: -0.03 * load, squash: 1 - 0.022 * load })
  if (swing > 0 && through < 0.5) {
    for (let i = 4; i >= 1; i--) figure(c, art, 'contact', { x: ox - 9 * i * (1 - swing) * u, y: oy, u, turn: -0.07 * i * (1 - swing), alpha: 0.18 * swing })
    if (swing >= 0.5) figure(c, art, 'contact', { x: ox, y: oy, u })
  }
  if (through > 0) for (const i of [2, 1, 0]) figure(c, art, 'follow', { x: ox, y: oy, u, turn: -0.09 * i * (1 - seg(t, HIT, HIT + 0.2)), alpha: i ? through * 0.2 : through < 0.5 ? 0 : 1 })
  if (!clip) { vignette(c, w, h, w / 2, h * 0.5); return }

  // Ball
  const meetY = -MEET[1] / METRE, side = clip.kind === 'wide' ? -1.15 : out === 'bowled' ? 0.34 : 0
  const incoming = (s: number): [number, number, number] => {
    const a = seg(s, 0, BOUNCE), b = seg(s, BOUNCE, HIT)
    const z = s < BOUNCE ? lerp(cam + 0.45, 17.9, a) : lerp(17.9, stand - 0.12, b)
    const y = s < BOUNCE ? eye + 0.25 + 0.3 * a - (eye + 0.51) * a ** 2 : 0.04 + 1.7 * b - (1.74 - meetY) * b * b
    const p = at(lerp(0.12, 0.05, a) * (1 - b) + side * (0.55 * a + 0.45 * b), y, z)
    return [p[0], p[1], 0.05 * p[2]]
  }
  const [hx, hy] = at(0, meetY, stand - 0.12)
  const roll = (x: number, z: number, hop: number, long: number) => (s: number): [number, number, number] => {
    const k = outCubic(seg(s, HIT, HIT + long)), p = at(x * k, 0.05 + meetY * (1 - k) * Math.abs(Math.cos(k * hop)), lerp(stand - 0.12, z, k))
    return [p[0], p[1], 0.05 * p[2]]
  }
  const leaving: ((s: number) => [number, number, number]) | null =
    clip.kind === 'dot' ? roll(-0.75, 18.1, 9, 0.9) : clip.kind === 'runs' || out === 'run_out' ? roll(-4.2, 17.2, 11, 0.7)
      : clip.kind === 'four' ? (s) => { const k = seg(s, HIT, HIT + 0.42), p = at(-1.35 * k, 0.06 + meetY * (1 - k) ** 2, lerp(stand - 0.12, cam + 0.5, k)); return [p[0], p[1], 0.05 * p[2]] }
        : clip.kind === 'six' ? (s) => { const k = seg(s, HIT, HIT + 0.75), e = outCubic(k); return [lerp(hx, w * 0.8, e), lerp(hy, h * 0.13, Math.sin(e * Math.PI / 2)), lerp(0.05, 0.012, e) * px] }
          : out === 'caught' ? (s) => { const k = (s - HIT) / 1.3; return [lerp(hx, w * 0.16, k), hy - Math.sin(clamp(k) * Math.PI) * h * 0.75 + k * h * 0.1, lerp(0.05, 0.075, k) * px] }
            : out === 'returned' ? (s) => { const k = seg(s, HIT, HIT + 0.5), p = at(0.35 * k, meetY + 0.95 * k, lerp(stand - 0.12, cam + 0.32, k)); return [p[0], p[1], 0.05 * p[2]] }
              : out === 'struck' || out === 'other' ? roll(-0.25, 18.6, 7, 0.6) : null
  if (t < HIT) {
    speed(c, w, h, w / 2, h * 0.5, t, 0.45 * (1 - seg(t, 0.1, 0.4)))
    trail(c, incoming, t, 0)
    ball(c, ...incoming(t), t * 14)
  } else if (leaving) {
    const [x, y, r] = leaving(t)
    trail(c, leaving, t, HIT)
    if (r < h && x > -r && !(clip.kind === 'six' && t > HIT + 0.75) && !(clip.kind === 'four' && t > HIT + 0.42)) ball(c, x, y, r, t * 11)
  } else if (missed && t < HIT + 0.35) {
    const k = seg(t, HIT, HIT + 0.35)
    const p = out === 'bowled' ? at(lerp(0.34, at2, clamp(k * 6)) + Math.max(0, k - 0.17) * 1.2, lerp(meetY, 0.42, clamp(k * 6)) + Math.max(0, k - 0.17) * 0.5, lerp(stand, 19.8, clamp(k * 6)) + Math.max(0, k - 0.17) * 3)
      : at(side * (1 + k * 0.1), meetY, stand + k * 5)
    ball(c, p[0], p[1], 0.05 * p[2], t * 14)
  }
  { const p = at(0.05 + side * 0.55, 0.02, 17.9); dust(c, p[0], p[1], 0.35 * p[2], seg(t, BOUNCE, BOUNCE + 0.45)) }
  if (!missed) flash(c, hx, hy, px * (big ? 0.75 : 0.4), seg(t, HIT, HIT + (big ? 0.28 : 0.18)))
  if (clip.kind === 'six' || clip.kind === 'four') speed(c, w, h, hx, hy, t, 0.8 * seg(t, HIT, HIT + 0.05) * (1 - seg(t, HIT + 0.25, HIT + 0.7)))
  if (clip.kind === 'six') {
    flash(c, w * 0.8, h * 0.13, h * 0.3, seg(t, HIT + 0.7, HIT + 1))
    const R = Math.min(w, h) * 0.42
    ;[[0.8, 0.17, 0.75], [0.2, 0.22, 1.05], [0.56, 0.1, 1.3], [0.9, 0.36, 1.5], [0.1, 0.4, 1.65]].forEach(([x, y, d], i) => firework(c, w * x!, h * y!, R * (0.8 + noise(i) * 0.4), t - HIT - d!, i))
  }
  if (clip.kind === 'four') [[0.15, 0.25, 0.5], [0.85, 0.25, 0.7], [0.5, 0.12, 0.95]].forEach(([x, y, d], i) => firework(c, w * x!, h * y!, Math.min(w, h) * 0.3, t - HIT - d!, i + 7))
  vignette(c, w, h, w / 2, h * 0.5)
}

function sprite(c: Ctx, im: HTMLImageElement, i: number, x: number, y: number, size: number, flip = false, turn = 0, alpha = 1) {
  const cell = im.naturalHeight
  c.save(); c.globalAlpha *= alpha; c.translate(x, y); c.rotate(turn); if (flip) c.scale(-1, 1)
  c.drawImage(im, i * cell, 0, cell, cell, -size / 2, -size, size, size)
  c.restore()
}
const RUN = [0, 1, 2, 1] as const

function field(c: Ctx, art: LiveArt, w: number, h: number) {
  stadium(c, art, w, h, h * 0.42, 1.12)
  const top = h * 0.75, g = c.createLinearGradient(0, top, 0, h)
  g.addColorStop(0, '#b99a63'); g.addColorStop(0.5, '#a98650'); g.addColorStop(1, '#80623a')
  c.fillStyle = 'rgba(110,100,48,.55)'; c.fillRect(0, top - h * 0.012, w, h)
  c.fillStyle = g; c.fillRect(0, top, w, h - top)
  for (let i = 0; i < 70; i++) {
    const r = (0.004 + noise(i + 9) * 0.014) * h
    c.beginPath(); c.ellipse(noise(i) * w, lerp(top, h, noise(i + 40)), r, r * 0.25, 0, 0, 7); c.fillStyle = noise(i + 5) < 0.55 ? 'rgba(66,44,20,.2)' : 'rgba(236,208,150,.18)'; c.fill()
  }
}
const LEFT = 0.1
const RIGHT = 0.9
function crease(c: Ctx, h: number, x: number, inwards: number) {
  const p = x + inwards * h * 0.14
  c.beginPath(); c.moveTo(p + h * 0.03, h * 0.75); c.lineTo(p + h * 0.045, h * 0.75); c.lineTo(p - h * 0.03, h); c.lineTo(p - h * 0.055, h); c.fillStyle = 'rgba(250,246,232,.85)'; c.fill()
}

/** From the side: both batters cross as often as they really ran. */
function shotRun(c: Ctx, art: LiveArt, w: number, h: number, t: number, clip: Clip) {
  const n = laps(clip), out = clip.kind === 'out', ground = h * 0.93, size = h * 0.66
  const x1 = w * LEFT, x2 = w * RIGHT, reach = h * 0.12
  // A run out ends one step short, with the stumps already down.
  const end = out ? LAP * 0.8 : NEVER
  field(c, art, w, h)
  crease(c, h, x1, 1); crease(c, h, x2, -1)
  wicket(c, x1, h * 0.86, h * 0.22, -1)
  wicket(c, x2, h * 0.86, h * 0.22, t - end)
  flash(c, x2, h * 0.75, h * 0.3, seg(t, end, end + 0.3))
  const runner = (y: number, s: number, first: boolean) => {
    const done = Math.min(n - 0.0001, t / LAP), lap = Math.floor(done), k = Math.min(1, t / LAP - lap)
    const right = first === (lap % 2 === 0)
    const go = lerp(k, smooth(k), 0.6), stop = out && first ? Math.min(go, 0.86 + seg(t, end, end + 0.5) * 0.05) : go
    const a = x1 + reach, b = x2 - reach, x = right ? lerp(a, b, stop) : lerp(b, a, stop)
    const gone = Math.abs(b - a) * (lap + stop), i = Math.floor(gone / (s * 0.27))
    const resting = t >= n * LAP || (out && t > end + 0.35)
    shadow(c, x, y, s * 0.33, 0.5)
    const hop = resting ? 0 : Math.abs(Math.sin((gone / (s * 0.54)) * Math.PI)) * s * 0.035
    if (!resting) sprite(c, art['batter-run'], RUN[(i + 3) % 4]!, x - (right ? 1 : -1) * s * 0.05, y - hop, s, !right, 0, 0.16)
    sprite(c, art['batter-run'], resting ? 1 : RUN[i % 4]!, x, y - hop, s, !right, 0.02 * (right ? 1 : -1))
    if (!resting) dust(c, x - (right ? 1 : -1) * s * 0.25, y, s * 0.16, (gone / (s * 0.54)) % 1)
  }
  runner(h * 0.83, size * 0.86, false)
  runner(ground, size, true)
  if (out) {
    const k = seg(t, end - 0.28, end)
    if (k < 1) ball(c, lerp(w * 0.45, x2, k), lerp(-h * 0.05, h * 0.7, k ** 0.8), h * 0.018, t * 14)
  }
  vignette(c, w, h, w / 2, h * 0.5)
}

/** The long way back: head down with the bat, or the duck. Steps follow the distance, so the feet never slide. */
function shotExit(c: Ctx, art: LiveArt, w: number, h: number, t: number, clip: Extract<Clip, { kind: 'out' }>) {
  field(c, art, w, h)
  const sx = w * 0.16
  crease(c, h, sx, 1)
  const broken = clip.how === 'bowled' || clip.how === 'stumped' || clip.how === 'run_out' || clip.how === 'other'
  wicket(c, sx, h * 0.86, h * 0.22, broken ? 9 : -1)
  const y = h * 0.94, k = t / EXIT
  if (clip.duck) {
    const size = h * 0.56, x = lerp(-size * 0.4, w + size * 0.4, k), step = (x + size * 0.4) / (size * 0.2)
    shadow(c, x, y, size * 0.36, 0.5)
    sprite(c, art.duck, Math.floor(step) % 4, x, y - Math.abs(Math.sin(step * Math.PI / 2)) * size * 0.03, size, false, Math.sin(step * Math.PI / 2) * 0.055)
    for (const [from, word] of [[0.2, 'Quack!'], [0.56, 'Quack…']] as const) {
      const a = seg(k, from, from + 0.04) * (1 - seg(k, from + 0.2, from + 0.24))
      if (a <= 0) continue
      const bx = x + size * 0.02, by = y - size * 1.13, f = h * 0.075
      c.save(); c.globalAlpha = a; c.font = `850 ${f}px 'Big Shoulders Variable', Impact, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'
      const bw = c.measureText(word).width + f
      c.fillStyle = '#fff8e1'; c.beginPath(); c.roundRect(bx - bw / 2, by - f * 0.8, bw, f * 1.6, f * 0.45); c.fill()
      c.beginPath(); c.moveTo(bx + f * 0.1, by + f * 0.7); c.lineTo(bx + f * 0.7, by + f * 0.7); c.lineTo(bx + f * 0.6, by + f * 1.25); c.fill()
      c.fillStyle = '#17130b'; c.fillText(word, bx, by + f * 0.05); c.restore()
    }
  } else {
    const size = h * 0.72, x = lerp(w * 0.3, w + size * 0.32, k), step = (x - w * 0.3) / (size * 0.3)
    shadow(c, x, y, size * 0.27, 0.55)
    sprite(c, art['batter-walk'], Math.floor(step * 8) % 8, x, y, size)
  }
  c.fillStyle = 'rgba(30,0,0,.16)'; c.fillRect(0, 0, w, h)
  vignette(c, w, h, w / 2, h * 0.5)
}

/** Without a clip the batter waits for the next ball. */
export function drawLive(c: Ctx, art: LiveArt, w: number, h: number, clip: Clip | null, t = 0) {
  c.clearRect(0, 0, w, h)
  if (!clip) return shotFront(c, art, w, h, 0, null)
  const a = front(clip), b = a + runTime(clip)
  c.save()
  const jolt = clip.kind === 'six' || clip.kind === 'four' || (clip.kind === 'out' && clip.how === 'bowled') ? (t < HIT || t > HIT + 0.45 ? 0 : 1 - (t - HIT) / 0.45) * h * 0.016 : 0
  if (jolt) { c.translate(w / 2 + Math.sin(t * 97) * jolt, h / 2 + Math.cos(t * 83) * jolt); c.scale(1.05, 1.05); c.translate(-w / 2, -h / 2) }
  if (t < a) shotFront(c, art, w, h, t, clip)
  else if (t < b) shotRun(c, art, w, h, t - a, clip)
  else if (clip.kind === 'out') shotExit(c, art, w, h, t - b, clip)
  c.restore()
  // A short dip to black joins the shots.
  const total = lengthOf(clip)
  const dark = Math.max(...[a, b, total].map((x) => 1 - clamp(Math.abs(t - x) / 0.12)), 1 - clamp(t / 0.15))
  if (dark > 0) { c.fillStyle = `rgba(0,0,0,${dark})`; c.fillRect(0, 0, w, h) }
}
