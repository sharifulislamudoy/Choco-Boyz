/** The players of the live films: each is one drawing cut at its joints, so every movement is continuous and nobody ever changes looks. */
import { clamp, lerp, smooth } from '../intro/scene'
import { PARTS } from './parts'

type Ctx = CanvasRenderingContext2D
export type Cast = keyof typeof PARTS
/** Each character twice: as drawn, and darker for the arm and leg on the far side. */
export type Puppets = Record<Cast, { near: CanvasImageSource; far: CanvasImageSource }>

/** Pixels of the drawings per metre. */
const PX = 317

export function shade(im: HTMLImageElement, amount: number): HTMLCanvasElement {
  const el = document.createElement('canvas')
  el.width = im.naturalWidth; el.height = im.naturalHeight
  const c = el.getContext('2d')!
  c.drawImage(im, 0, 0)
  if (amount) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(24,18,34,${amount})`; c.fillRect(0, 0, el.width, el.height) }
  return el
}

/** In metres from the point below the hip, forwards and up; hands from the shoulder. Hand and foot 1 are the near ones. */
export interface Pose {
  hip: number; lean: number; nod: number
  f1x: number; f1y: number; f2x: number; f2y: number
  h1x: number; h1y: number; h2x: number; h2y: number
  /** Direction of the blade: 0 down, forwards positive. */
  bat: number
}
export const STAND: Pose = { hip: 0.95, lean: 0.03, nod: 0, f1x: -0.13, f1y: 0, f2x: 0.13, f2y: 0, h1x: 0.05, h1y: -0.68, h2x: 0.1, h2y: -0.66, bat: 0 }
const NAMES = Object.keys(STAND) as (keyof Pose)[]

/** Smooth curve through all points, resting at both ends. */
export function curve(points: readonly (readonly [number, number])[], t: number): number {
  const n = points.length - 1
  if (t <= points[0]![0]) return points[0]![1]
  if (t >= points[n]![0]) return points[n]![1]
  let i = 0
  while (t > points[i + 1]![0]) i++
  const slope = (j: number) => {
    if (j <= 0 || j >= n) return 0
    const [a, b, c] = [points[j - 1]!, points[j]!, points[j + 1]!]
    const p = (b[1] - a[1]) / (b[0] - a[0]), q = (c[1] - b[1]) / (c[0] - b[0])
    // No swinging past a turning point.
    return p * q <= 0 ? 0 : (2 * p * q) / (p + q)
  }
  const [t0, v0] = points[i]!, [t1, v1] = points[i + 1]!, d = t1 - t0, k = (t - t0) / d
  return v0 * (1 + 2 * k) * (1 - k) ** 2 + slope(i) * d * k * (1 - k) ** 2 + v1 * k * k * (3 - 2 * k) + slope(i + 1) * d * k * k * (k - 1)
}
/** A movement from key poses; whatever a key leaves out stays as before. */
export function act(start: Pose, keys: readonly (readonly [number, Partial<Pose>])[]): (t: number) => Pose {
  let last = start
  const full = keys.map(([t, p]) => [t, (last = { ...last, ...p })] as const)
  const tracks = NAMES.map((n) => [n, full.map(([t, p]) => [t, p[n]] as const)] as const)
  return (t) => Object.fromEntries(tracks.map(([n, points]) => [n, curve(points, t)])) as unknown as Pose
}
export const blend = (a: Pose, b: Pose, k: number): Pose => (k <= 0 ? a : k >= 1 ? b : (Object.fromEntries(NAMES.map((n) => [n, lerp(a[n], b[n], k)])) as unknown as Pose))

/** One leg over a full stride: on the ground it moves back exactly as fast as the body moves on, so feet never slide. */
function leg(phase: number, long: number, down: number, lift: number): [number, number] {
  const p = phase - Math.floor(phase), reach = (long * down) / 2
  if (p < down) return [lerp(reach, -reach, p / down), 0]
  const k = (p - down) / (1 - down), v = -long * (1 - down)
  const x = -reach * (1 + 2 * k) * (1 - k) ** 2 + v * k * (1 - k) ** 2 + reach * k * k * (3 - 2 * k) + v * k * k * (k - 1)
  return [x, lift * Math.sin(Math.PI * k ** 0.8) ** 1.5]
}
const RUN = 2.5
export function run(gone: number, bat = false): Pose {
  const p = gone / RUN, [f1x, f1y] = leg(p, RUN, 0.34, 0.42), [f2x, f2y] = leg(p + 0.5, RUN, 0.34, 0.42)
  const s = Math.cos((p - 0.02) * Math.PI * 2)
  return { hip: 0.875 - 0.035 * Math.cos((p - 0.17) * Math.PI * 4), lean: 0.3 + 0.03 * Math.cos(p * Math.PI * 4), nod: -0.14, f1x, f1y, f2x, f2y,
    h1x: 0.08 - 0.32 * s, h1y: -0.4 + 0.1 * Math.abs(s) - 0.08 * s, h2x: 0.1 + 0.34 * s, h2y: -0.38 + 0.12 * Math.abs(s) + 0.08 * s, bat: bat ? 0.75 - 0.5 * s : 0 }
}
const WALK = 1.25
export function walk(gone: number): Pose {
  const p = gone / WALK, [f1x, f1y] = leg(p, WALK, 0.6, 0.09), [f2x, f2y] = leg(p + 0.5, WALK, 0.6, 0.09)
  const s = Math.cos(p * Math.PI * 2)
  return { hip: 0.935 + 0.018 * Math.cos((p - 0.3) * Math.PI * 4), lean: 0.1, nod: 0.36 + 0.03 * Math.cos(p * Math.PI * 4), f1x, f1y, f2x, f2y, h1x: 0.04 - 0.13 * s, h1y: -0.67, h2x: 0.04 + 0.16 * s, h2y: -0.66, bat: 0.12 - 0.2 * s }
}

type Row = readonly number[]
export type P2 = [number, number]
const away = (a: P2, dir: number, d: number): P2 => [a[0] + Math.cos(dir) * d, a[1] + Math.sin(dir) * d]
/** Joint between two bones; `side` picks the way it bends. */
function bend(a: P2, b: P2, l1: number, l2: number, side: number): { mid: P2; end: P2 } {
  const dx = b[0] - a[0], dy = b[1] - a[1], far = Math.hypot(dx, dy) || 1, d = clamp(far, Math.abs(l1 - l2) + 2, l1 + l2 - 0.5)
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * side, ux = dx / far, uy = dy / far
  return { mid: [a[0] + ux * along + uy * out, a[1] + uy * along - ux * out], end: [a[0] + ux * d, a[1] + uy * d] }
}
const size = (r: Row, k = 1) => Math.hypot(r[6]! - r[4]!, (r[7]! - r[5]!) * k)

export type Who = 'batter' | 'fielder' | 'keeper'
const KIT = {
  batter: { sheet: 'man', shin: 'shin', foot: 'foot', fore: 'fore' },
  fielder: { sheet: 'field', shin: 'shin', foot: 'foot', fore: 'fore' },
  keeper: { sheet: 'field', shin: 'pad', foot: 'boot', fore: 'glove' },
} as const
const BAT = [1.25, 1.75] as const

/** All joints of a pose, in drawing pixels, down positive. */
function joints(who: Who, p: Pose, bat: boolean) {
  const kit = KIT[who], t = PARTS[kit.sheet] as Record<string, Row>
  const hip: P2 = [0, -p.hip * PX], torso = t.torso!, cos = Math.cos(p.lean), sin = Math.sin(p.lean)
  const on = (x: number, y: number): P2 => { const dx = x - torso[4]!, dy = y - torso[5]!; return [hip[0] + dx * cos - dy * sin, hip[1] + dx * sin + dy * cos] }
  const shoulder = on(torso[6]!, torso[7]!), neck = on(torso[8]!, torso[9]!)
  const upper = size(t.upper!), fore = size(t[kit.fore]!)
  const arm = (x: number, y: number, dx = 0): { from: P2; mid: P2; end: P2 } => { const from: P2 = [shoulder[0] + dx, shoulder[1]]; return { from, ...bend(from, [shoulder[0] + x * PX, shoulder[1] - y * PX], upper, fore, -1) } }
  const thigh = size(t.thigh!), shin = size(t[kit.shin]!), high = size(t[kit.foot]!)
  const step = (x: number, y: number) => {
    const free = bend(hip, [x * PX, -y * PX - high], thigh, shin, 1)
    const slope = Math.atan2(free.end[1] - free.mid[1], free.end[0] - free.mid[0]) - Math.PI / 2
    // In the air the toes hang down, on the ground the sole is flat.
    return { ...free, tilt: slope * smooth(clamp(y / 0.2)) * 0.8 }
  }
  const near = arm(p.h1x, p.h1y), far = arm(p.h2x, p.h2y, 10)
  const blade = Math.PI / 2 - p.bat
  return { kit, t, hip, neck, near, far, leg1: step(p.f1x, p.f1y), leg2: step(p.f2x, p.f2y), blade, middle: bat ? away(near.end, blade, 0.55 * PX) : near.end }
}
/** Where the near hand, or the middle of the blade, is: metres forwards and up from the root. */
export function handOf(who: Who, p: Pose): P2 { const j = joints(who, p, false); return [j.near.end[0] / PX, -j.near.end[1] / PX] }
export function bladeOf(p: Pose): P2 { const j = joints('batter', p, true); return [j.middle[0] / PX, -j.middle[1] / PX] }

export interface Place { x: number; y: number; /** Pixels per metre. */ m: number; /** 1 looks right, -1 left; in between while turning. */ way?: number; turn?: number }
export function player(c: Ctx, art: Puppets, who: Who, p: Pose, { x, y, m, way = 1, turn = 0 }: Place, holds: 'bat' | 'ball' | null = null) {
  const j = joints(who, p, holds === 'bat'), { t, kit } = j, img = art[kit.sheet]
  const at = (im: CanvasImageSource, r: Row, from: P2, angle: number, sx = 1, sy = 1) => {
    c.save(); c.translate(from[0], from[1]); c.rotate(angle); if (sx !== 1 || sy !== 1) c.scale(sx, sy)
    c.drawImage(im, r[0]!, r[1]!, r[2]!, r[3]!, -r[4]!, -r[5]!, r[2]!, r[3]!); c.restore()
  }
  const bone = (im: CanvasImageSource, r: Row, a: P2, b: P2) => at(im, r, a, Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(r[7]! - r[5]!, r[6]! - r[4]!))
  const limb = (im: CanvasImageSource, l: ReturnType<typeof joints>['leg1']) => {
    at(im, t[kit.foot]!, l.end, l.tilt)
    bone(im, t[kit.shin]!, l.mid, l.end); bone(im, t.thigh!, j.hip, l.mid)
  }
  c.save()
  c.translate(x, y); c.rotate(turn)
  const k = m / PX
  c.scale(k * (Math.abs(way) < 0.12 ? 0.12 : way), k)
  bone(img.far, t.upper!, j.far.from, j.far.mid); bone(img.far, t[kit.fore]!, j.far.mid, j.far.end)
  limb(img.far, j.leg2); limb(img.near, j.leg1)
  at(img.near, t.head!, j.neck, p.lean + p.nod)
  at(img.near, t.torso!, j.hip, p.lean)
  if (holds === 'bat') { const r = PARTS.man.bat; at(img.near, r, j.near.end, j.blade - Math.PI / 2, ...BAT) }
  bone(img.near, t.upper!, j.near.from, j.near.mid)
  bone(img.near, holds === 'ball' ? PARTS.field.held : t[kit.fore]!, j.near.mid, j.near.end)
  c.restore()
}

/** The umpire looks at the viewer. Angles in radians away from the body, 0 hanging down; `fore` bends the elbow further. */
export interface Signal { left: number; leftFore: number; right: number; rightFore: number; finger: boolean; nod: number }
export function umpire(c: Ctx, art: Puppets, x: number, y: number, tall: number, s: Signal) {
  const im = art.umpire.near, t = PARTS.umpire, k = tall / t.body[3]
  const arm = (upper: Row, fore: Row, px: number, py: number, a: number, b: number) => {
    const long = upper[7]! - upper[5]!
    c.save(); c.translate(px - t.body[4], py - t.body[5]); c.rotate(a)
    c.drawImage(im, upper[0]!, upper[1]!, upper[2]!, upper[3]!, -upper[4]!, -upper[5]!, upper[2]!, upper[3]!)
    c.translate(0, long); c.rotate(b)
    c.drawImage(im, fore[0]!, fore[1]!, fore[2]!, fore[3]!, -fore[4]!, -fore[5]!, fore[2]!, fore[3]!); c.restore()
  }
  c.save(); c.translate(x, y); c.scale(k, k * (1 - s.nod * 0.012))
  c.drawImage(im, t.body[0], t.body[1], t.body[2], t.body[3], -t.body[4], -t.body[5], t.body[2], t.body[3])
  arm(t.upper, s.finger ? t.point : t.open, t.body[6], t.body[7], s.left, s.leftFore)
  arm(t.upper2, t.open2, t.body[8], t.body[9], -s.right, -s.rightFore)
  c.restore()
}

/** The duck waddles: two legs on the stride, the body rocking over them. `size` is its height in pixels. */
export function duck(c: Ctx, art: Puppets, x: number, y: number, size: number, gone: number) {
  const { body, leg: l } = PARTS.duck, k = size / 300, p = (gone / size) * 2.6
  const step = (phase: number) => { const q = phase - Math.floor(phase); return q < 0.55 ? { a: lerp(0.05, 0.85, q / 0.55), up: 0 } : { a: lerp(0.85, 0.05, smooth((q - 0.55) / 0.45)), up: Math.sin(((q - 0.55) / 0.45) * Math.PI) * 13 } }
  const rock = Math.sin(p * Math.PI * 2) * 0.05, bob = Math.abs(Math.sin(p * Math.PI * 2)) * 5
  c.save(); c.translate(x, y); c.scale(k, k)
  const draw = (im: CanvasImageSource, dx: number, phase: number) => { const s = step(phase); c.save(); c.translate(dx, -54 - s.up); c.rotate(s.a - 0.1); c.drawImage(im, l[0], l[1], l[2], l[3], -l[4], -l[5], l[2], l[3]); c.restore() }
  draw(art.duck.far, 18, p + 0.5)
  draw(art.duck.near, -14, p)
  c.translate(0, -bob - 34); c.rotate(rock)
  c.drawImage(art.duck.near, body[0], body[1], body[2], body[3], -body[4], -body[3], body[2], body[3])
  c.restore()
}
