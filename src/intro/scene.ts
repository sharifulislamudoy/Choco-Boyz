/**
 * The opening film, drawn as a pure function of time so that every frame can be checked on its own.
 * Shot 1: the bowler runs in and lets go. Shot 2: the camera chases the ball to the batter. Then the blast opens the page.
 */
import { drawBlast, noise, prepareBlast } from './blast'

type P = readonly [number, number]
type Ctx = CanvasRenderingContext2D

const LEAP = 0.52
const LAND = 0.94
const RELEASE = 1.03
const CUT = 1.28
const BOUNCE = 1.84
export const HIT = 2.36
/** From here on the page shows through and can be used. */
export const OPEN = HIT + 0.42
export const END = 3.5

/** Corner and foot of each drawing, in units of its 750 x 500 pose sheet, where a man is 400 tall. */
const POSES = {
  run: { x: 12, y: 55, w: 230, h: 441, foot: [118, 478] },
  leap: { x: 288, y: 0, w: 164, h: 456, foot: [366, 440] },
  release: { x: 548, y: 0, w: 136, h: 498, foot: [594, 484] },
  stance: { x: 12, y: 8, w: 244, h: 474, foot: [221, 460] },
  contact: { x: 300, y: 50, w: 140, h: 434, foot: [377, 460] },
  follow: { x: 514, y: 0, w: 226, h: 486, foot: [558, 463] },
} as const
type Pose = keyof typeof POSES
export const METRE = 400 / 1.8
/** Middle of the blade at the hit, and the ball in the bowler's raised hand, seen from the foot. */
export const MEET: P = [360 - 377, 330 - 460]
const HAND: P = [576 - 594, 16 - 484]

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k
export const mix = (a: P, b: P, k: number): P => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
export const smooth = (k: number) => k * k * (3 - 2 * k)
export const outCubic = (k: number) => 1 - (1 - k) ** 3

export type Art = Record<Pose | 'stadium', CanvasImageSource>

export async function loadPictures<N extends string>(names: readonly N[]): Promise<Record<N, HTMLImageElement>> {
  const list = await Promise.all(names.map(async (n) => {
    const im = new Image()
    im.src = `/film/${n}.webp`
    await im.decode()
    return [n, im] as const
  }))
  return Object.fromEntries(list) as Record<N, HTMLImageElement>
}
export const loadArt = (): Promise<Art> => loadPictures([...(Object.keys(POSES) as Pose[]), 'stadium'])

interface Place { x: number; y: number; u: number; turn?: number; alpha?: number; squash?: number }
export function figure<N extends Pose>(c: Ctx, art: Record<N, CanvasImageSource>, name: N, { x, y, u, turn = 0, alpha = 1, squash = 1 }: Place) {
  if (alpha <= 0.01) return
  const p = POSES[name]
  c.save()
  c.globalAlpha *= alpha
  c.translate(x, y)
  c.rotate(turn)
  c.scale(u, u * squash)
  c.drawImage(art[name], p.x - p.foot[0], p.y - p.foot[1], p.w, p.h)
  c.restore()
}

export function ball(c: Ctx, x: number, y: number, r: number, spin: number) {
  if (r < 0.3) return
  c.save()
  c.translate(x, y)
  c.beginPath(); c.arc(0, 0, r, 0, 7); c.clip()
  const g = c.createRadialGradient(-r * 0.36, -r * 0.42, r * 0.04, -r * 0.1, -r * 0.12, r * 1.15)
  g.addColorStop(0, '#ffd9c4'); g.addColorStop(0.1, '#e0543f'); g.addColorStop(0.42, '#a31a17'); g.addColorStop(0.8, '#4b0809'); g.addColorStop(1, '#1c0203')
  c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2)
  c.rotate(spin)
  // The proud seam: two rows of stitches either side of a ridge
  c.lineWidth = r * 0.17; c.strokeStyle = 'rgba(40,4,4,.55)'
  c.beginPath(); c.ellipse(r * 0.1, 0, r * 0.3, r * 1.05, 0, Math.PI / 2, Math.PI * 1.5); c.stroke()
  c.lineWidth = r * 0.035; c.strokeStyle = '#e9d5b4'
  c.beginPath(); c.ellipse(r * 0.1, 0, r * 0.3, r * 1.05, 0, Math.PI / 2, Math.PI * 1.5); c.stroke()
  if (r > 5) {
    c.lineCap = 'round'; c.lineWidth = r * 0.04
    c.beginPath()
    for (let i = -9; i <= 9; i++) {
      const a = Math.PI + i * 0.15, px = r * 0.1 + Math.cos(a) * r * 0.3, py = Math.sin(a) * r * 1.05
      c.moveTo(px - r * 0.12, py - r * 0.03); c.lineTo(px - r * 0.05, py + r * 0.02)
      c.moveTo(px + r * 0.05, py + r * 0.02); c.lineTo(px + r * 0.12, py - r * 0.03)
    }
    c.stroke()
  }
  c.restore()
}

/** The painting, placed so that its grass line sits on `horizon`. */
export function stadium(c: Ctx, art: Pick<Art, 'stadium'>, w: number, h: number, horizon: number, zoom: number, shift = 0) {
  const line = 0.475
  const s = Math.max(w / 1350, horizon / (900 * line), (h - horizon) / (900 * (1 - line))) * zoom * 1.03
  c.drawImage(art.stadium, w / 2 - 675 * s + shift, horizon - 900 * line * s, 1350 * s, 900 * s)
}

export function speed(c: Ctx, w: number, h: number, cx: number, cy: number, t: number, power: number) {
  if (power <= 0.02) return
  const far = Math.hypot(w, h), step = Math.floor(t * 24)
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 40; i++) {
    const a = ((i + noise(i + step * 7)) / 40) * Math.PI * 2
    const r = far * (0.27 + noise(i * 3 + step) * 0.24), wide = 0.0025 + noise(i + step * 3) * 0.007
    c.beginPath()
    c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    c.lineTo(cx + Math.cos(a - wide) * far, cy + Math.sin(a - wide) * far)
    c.lineTo(cx + Math.cos(a + wide) * far, cy + Math.sin(a + wide) * far)
    c.fillStyle = `rgba(255,232,190,${0.26 * power})`
    c.fill()
  }
  c.restore()
}
export function vignette(c: Ctx, w: number, h: number, cx: number, cy: number) {
  const g = c.createRadialGradient(cx, cy, Math.min(w, h) * 0.4, cx, cy, Math.hypot(w, h) * 0.65)
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.6)')
  c.fillStyle = g; c.fillRect(0, 0, w, h)
}
export function shadow(c: Ctx, x: number, y: number, r: number, a = 0.55) {
  if (r <= 0) return
  c.save(); c.translate(x, y); c.scale(1, 0.17)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.6, `rgba(0,0,0,${a * 0.6})`); g.addColorStop(1, 'rgba(0,0,0,0)')
  c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2); c.restore()
}
export function soil(c: Ctx, horizon: number, h: number) {
  const g = c.createLinearGradient(0, horizon, 0, h)
  g.addColorStop(0, '#b99a63'); g.addColorStop(0.35, '#a98650'); g.addColorStop(1, '#6d5130')
  return g
}

const eyeLine = (w: number, h: number) => h * (w < h ? 0.42 : 0.39)

function shotBowler(c: Ctx, art: Art, w: number, h: number, t: number) {
  const near = smooth(seg(t, 0, LAND))
  const u = Math.min((h * 0.7) / 486, (w * 0.96) / 260) * lerp(0.42, 1, near)
  const horizon = h * lerp(0.47, 0.43, near), ground = lerp(h * 0.66, h * 0.88, near)
  const stride = t * Math.PI * 5.4
  stadium(c, art, w, h, horizon, lerp(1, 1.12, near), Math.sin(stride / 2) * h * 0.004)
  c.beginPath(); c.moveTo(w / 2 - u * 26, horizon + h * 0.02); c.lineTo(w / 2 + u * 26, horizon + h * 0.02); c.lineTo(w / 2 + u * 190, h); c.lineTo(w / 2 - u * 190, h)
  c.fillStyle = soil(c, horizon, h); c.fill()
  speed(c, w, h, w / 2, h * 0.42, t, 0.25 + 0.75 * seg(t, LAND - 0.08, RELEASE))

  const x = w / 2
  const jump = Math.sin(Math.PI * seg(t, LEAP - 0.04, LAND)) * 46 * u
  shadow(c, x, ground + 2 * u, (150 - jump * 0.6 / u) * u, 0.6)
  // Dust kicked up by the landing foot
  const land = seg(t, LAND, LAND + 0.3)
  dust(c, x, ground, u * 120, land)

  const bob = Math.abs(Math.sin(stride)) * 13 * u * (1 - seg(t, LEAP - 0.1, LEAP))
  const toLeap = smooth(seg(t, LEAP - 0.045, LEAP + 0.03)), toLand = smooth(seg(t, LAND - 0.05, LAND + 0.02))
  // Between two drawings a few faint in-betweens carry the movement, as animators do.
  // One figure is always solid, so nobody turns to glass while changing pose.
  const run = { x: x + Math.sin(stride) * 5 * u, y: ground - bob, u, turn: Math.sin(stride) * 0.025 }
  figure(c, art, 'run', { ...run, alpha: toLeap < 0.5 ? 1 : (1 - toLeap) * 0.7 })
  const leapTurn = lerp(-0.05, 0.05, seg(t, LEAP, LAND))
  for (const g of [0.05, 0.025, 0]) {
    const j = Math.sin(Math.PI * seg(t - g, LEAP - 0.04, LAND)) * 46 * u
    figure(c, art, 'leap', { x: x + 4 * u, y: ground - j - 10 * u, u, turn: leapTurn, alpha: (g ? 0.16 : 1) * (toLeap < 0.5 ? 0 : toLand < 0.5 ? 1 : (1 - toLand) * 0.7) })
  }
  const drive = outCubic(seg(t, LAND, CUT))
  if (toLand > 0) {
    // The arm comes over in a blur
    const whirl = seg(t, LAND - 0.05, LAND + 0.09)
    if (whirl < 1) for (let i = 5; i >= 1; i--) figure(c, art, 'release', { x, y: ground, u, turn: -0.055 * i * (1 - whirl), alpha: 0.13 * toLand })
    figure(c, art, 'release', { x: x + 6 * u * drive, y: ground, u: u * (1 + 0.05 * drive), turn: lerp(-0.05, 0.07, drive), alpha: toLand < 0.5 ? 0 : 1 })
  }
  vignette(c, w, h, w / 2, h * 0.45)
  if (t >= RELEASE) {
    // Out of the hand and straight into the lens
    const k = seg(t, RELEASE, CUT)
    const at = mix([x + HAND[0] * u, ground + HAND[1] * u], [w / 2, eyeLine(w, h)], outCubic(k))
    speed(c, w, h, at[0], at[1], t, 1)
    ball(c, at[0], at[1], lerp(12 * u, Math.hypot(w, h) * 0.64, k ** 3), t * 9)
  }
}

export function dust(c: Ctx, x: number, y: number, r: number, k: number) {
  if (k <= 0 || k >= 1) return
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, d = outCubic(k) * r * (0.35 + noise(i) * 0.65), s = r * (0.14 + noise(i + 8) * 0.2) * (0.6 + k)
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.25 - outCubic(k) * noise(i + 4) * r * 0.55
    const g = c.createRadialGradient(px, py, 0, px, py, s); g.addColorStop(0, `rgba(222,190,140,${0.42 * (1 - k)})`); g.addColorStop(1, 'rgba(222,190,140,0)')
    c.fillStyle = g; c.fillRect(px - s, py - s, s * 2, s * 2)
  }
}

function shotBatter(c: Ctx, art: Art, w: number, h: number, t: number): readonly [number, number, number] {
  const horizon = eyeLine(w, h)
  const px = Math.min(h * 0.36, w / 1.3)
  const stand = 19.1, close = 3.3, eye = 1.12
  const f = px * close
  const cam = (stand - close) * smooth(seg(t, CUT, HIT - 0.04) ** 0.92)
  const at = (x: number, y: number, z: number): [number, number, number] => { const s = f / Math.max(0.05, z - cam); return [w / 2 + x * s, horizon + (eye - y) * s, s] }
  stadium(c, art, w, h, horizon, 62 / (62 - cam))

  const quad = (x1: number, x2: number, z1: number, z2: number, color: string | CanvasGradient) => {
    z1 = Math.max(z1, cam + 0.35); if (z2 <= z1) return
    const a = at(x1, 0, z1), b = at(x2, 0, z1), d = at(x2, 0, z2), e = at(x1, 0, z2)
    c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.lineTo(e[0], e[1]); c.fillStyle = color; c.fill()
  }
  quad(-1.62, 1.62, 0, 21.8, 'rgba(110,100,48,.55)')
  quad(-1.5, 1.5, 0, 21.6, soil(c, horizon, h))
  for (let i = 0; i < 90; i++) {
    const [mx, my, ms] = at(noise(i + 50) * 2.8 - 1.4, 0, noise(i) * 21)
    if (my < horizon || my > h * 1.1) continue
    const r = (0.02 + noise(i + 9) * 0.07) * ms
    c.beginPath(); c.ellipse(mx, my, r, r * 0.22, 0, 0, 7); c.fillStyle = noise(i + 5) < 0.55 ? 'rgba(66,44,20,.2)' : 'rgba(236,208,150,.15)'; c.fill()
  }
  const chalk = 'rgba(250,246,232,.92)'
  quad(-1.8, 1.8, 17.95, 18.03, chalk); quad(-1.32, 1.32, 19.75, 19.83, chalk)
  quad(-1.36, -1.31, 17, 20.4, chalk); quad(1.31, 1.36, 17, 20.4, chalk)
  // Stumps and bails
  const wicket = -0.62
  for (const x of [-0.11, 0, 0.11]) {
    const [sx, sy, s] = at(wicket + x, 0, 19.8), r = 0.021 * s
    const g = c.createLinearGradient(sx - r, 0, sx + r, 0); g.addColorStop(0, '#8a6328'); g.addColorStop(0.35, '#f6dc9f'); g.addColorStop(1, '#6b4818')
    c.fillStyle = g; c.fillRect(sx - r, sy - 0.71 * s, r * 2, 0.71 * s)
  }
  { const [sx, sy, s] = at(wicket, 0, 19.8); c.fillStyle = '#e8c880'; c.fillRect(sx - 0.13 * s, sy - 0.735 * s, 0.26 * s, 0.028 * s) }

  // Ball flight
  const meetY = -MEET[1] / METRE
  const k1 = seg(t, CUT, BOUNCE), k2 = seg(t, BOUNCE, HIT)
  const bx = lerp(0, 0.1, k1) - 0.1 * k2
  const bz = t < BOUNCE ? lerp(0.13, 14.6, k1 ** 1.05) : lerp(14.6, stand - 0.12, k2 ** 0.85)
  const by = t < BOUNCE ? eye + 0.5 * k1 - (eye + 0.46) * k1 ** 2.1 : 0.04 + 1.9 * k2 - (1.94 - meetY) * k2 * k2
  const [bpx, bpy, bs] = at(bx, by, bz)
  const [hx, hy] = at(0, meetY, stand - 0.12)

  // The batter's front foot stays put, so that the bat arrives where the ball does.
  const [ox, oy, os] = at(-MEET[0] / METRE, 0, stand)
  const u = os / METRE
  shadow(c, ox - 50 * u, oy + 4 * u, 190 * u, 0.6)
  if (t > CUT + 0.05 && t < HIT) shadow(c, ...(at(bx, 0, bz).slice(0, 2) as [number, number]), 0.11 * bs, 0.6)
  speed(c, w, h, w / 2, horizon + px * 0.2, t, 0.9 * (1 - seg(t, 2.02, 2.16)) + seg(t, 2.2, HIT))

  const load = smooth(seg(t, 1.95, 2.22))
  const swing = smooth(seg(t, 2.23, 2.31)), through = smooth(seg(t, HIT + 0.01, HIT + 0.09))
  const breath = Math.sin(t * 8) * 0.006 * (1 - load)
  figure(c, art, 'stance', { x: ox - 7 * load * u + 12 * swing * u, y: oy, u, turn: -0.03 * load + 0.1 * swing, squash: 1 + breath - 0.022 * load, alpha: t < 2.275 ? 1 : 0.6 * (1 - seg(t, 2.275, 2.33)) })
  if (swing > 0) {
    for (let i = 4; i >= 1; i--) figure(c, art, 'contact', { x: ox - 9 * i * (1 - swing) * u, y: oy, u, turn: -0.07 * i * (1 - swing), alpha: 0.18 * swing * (1 - through) })
    figure(c, art, 'contact', { x: ox, y: oy, u, turn: lerp(-0.05, 0, seg(t, 2.24, HIT)), alpha: t < 2.275 ? 0 : through < 0.5 ? 1 : 1 - through })
    sweep(c, ox, oy, u, t)
  }
  if (through > 0) for (const i of [2, 1, 0]) figure(c, art, 'follow', { x: ox, y: oy, u, turn: -0.09 * i * (1 - seg(t, HIT, HIT + 0.2)), alpha: i ? through * 0.2 : through < 0.5 ? 0 : 1 })

  dust(c, ...(at(0.1, 0.02, Math.max(14.6, cam + 0.8)).slice(0, 2) as [number, number]), 0.42 * at(0, 0, Math.max(14.6, cam + 0.8))[2], seg(t, BOUNCE, BOUNCE + 0.45))
  if (t < HIT) {
    // Streak behind the ball
    if (t > CUT + 0.12) {
      const tail = at(bx, by + (t < BOUNCE ? 0.12 : -0.06), Math.max(cam + 0.9, bz - 1.5)), r = 0.066 * bs
      const g = c.createLinearGradient(bpx, bpy, tail[0], tail[1]); g.addColorStop(0, 'rgba(255,214,180,.5)'); g.addColorStop(1, 'rgba(255,214,180,0)')
      c.beginPath(); c.moveTo(bpx - r, bpy); c.lineTo(tail[0], tail[1]); c.lineTo(bpx + r, bpy); c.fillStyle = g; c.fill()
    }
    ball(c, bpx, bpy, 0.068 * bs, t * 14)
  }
  vignette(c, w, h, w / 2, horizon + px * 0.2)
  return [hx, hy, px]
}

/** Light trail of the blade, from the backlift down to the ball. */
function sweep(c: Ctx, x: number, y: number, u: number, t: number) {
  const k = seg(t, 2.24, HIT), fade = 1 - seg(t, HIT - 0.03, HIT + 0.05)
  if (fade <= 0) return
  c.save()
  c.translate(x, y); c.scale(u, u)
  c.globalCompositeOperation = 'lighter'
  const from = -2.25, to = lerp(from, -4.62, outCubic(k)), tail = Math.min(from, to + 1.15)
  const cx = -45, cy = -265
  // Layers of different length make the trail fade out towards its tail.
  for (let i = 0; i < 7; i++) {
    const start = lerp(tail, to, i / 7)
    const g = c.createRadialGradient(cx, cy, 70, cx, cy, 200)
    g.addColorStop(0, 'rgba(255,228,180,0)'); g.addColorStop(0.9, `rgba(255,236,200,${0.085 * fade})`); g.addColorStop(1, 'rgba(255,236,200,0)')
    c.beginPath(); c.arc(cx, cy, 200, start, to, true); c.arc(cx, cy, 70, to, start); c.fillStyle = g; c.fill()
  }
  c.restore()
}

export function drawIntro(c: Ctx, art: Art, w: number, h: number, t: number) {
  c.clearRect(0, 0, w, h)
  c.save()
  const kick = (at: number, len: number, size: number) => (t < at || t > at + len ? 0 : size * (1 - (t - at) / len))
  const shake = (kick(BOUNCE, 0.16, 0.006) + kick(HIT, 0.55, 0.024) + kick(LAND, 0.14, 0.01)) * Math.min(w, h)
  if (shake) {
    // Slightly enlarged so that shaking never shows an edge.
    const z = 1 + (shake * 2.4) / Math.min(w, h)
    c.translate(w / 2 + Math.sin(t * 97) * shake, h / 2 + Math.cos(t * 83) * shake)
    c.scale(z, z); c.translate(-w / 2, -h / 2)
  }
  if (t < CUT) { shotBowler(c, art, w, h, t); prepareBlast() }
  else {
    const [x, y, px] = shotBatter(c, art, w, h, Math.min(t, HIT + 0.4))
    if (t >= HIT) drawBlast(c, w, h, t - HIT, END - HIT - 0.05, x, y, px)
  }
  c.restore()
}
