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

/** All joints of a pose, in drawing pixels, down positive. */
function joints(who: Who, p: Pose) {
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
  return { kit, t, hip, neck, near, far, leg1: step(p.f1x, p.f1y), leg2: step(p.f2x, p.f2y), blade: Math.PI / 2 - p.bat }
}
/** Where the near hand is: metres forwards and up from the root. */
export function handOf(who: Who, p: Pose): P2 { const j = joints(who, p); return [j.near.end[0] / PX, -j.near.end[1] / PX] }

export interface Place { x: number; y: number; /** Pixels per metre. */ m: number; /** 1 looks right, -1 left; in between while turning. */ way?: number; turn?: number }
export function player(c: Ctx, art: Puppets, who: Who, p: Pose, { x, y, m, way = 1, turn = 0 }: Place, holds: 'bat' | 'ball' | null = null) {
  const j = joints(who, p), { t, kit } = j, img = art[kit.sheet]
  const at = (im: CanvasImageSource, r: Row, from: P2, angle: number) => {
    c.save(); c.translate(from[0], from[1]); c.rotate(angle)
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
  if (holds === 'bat') { const r = PARTS.side.bat; at(art.side.near, [r[0], r[1], r[2], r[3], r[4], (r[5] + r[7]) / 2], j.near.end, j.blade - Math.PI / 2) }
  bone(img.near, t.upper!, j.near.from, j.near.mid)
  bone(img.near, holds === 'ball' ? PARTS.field.held : t[kit.fore]!, j.near.mid, j.near.end)
  c.restore()
}

/* The batter while batting: side-on, chest to the viewer, both hands on the bat. Foot 1 is the back one, hand 1 the grip. */
const S = PARTS.side
function sideOn(p: Pose) {
  const t = S.torso, cos = Math.cos(p.lean), sin = Math.sin(p.lean), hip: P2 = [0, -p.hip * PX]
  // Knees bent, the upper body comes forward, towards the viewer.
  const squat = lerp(0.86, 1, clamp((p.hip - 0.8) / 0.14))
  const on = (x: number, y: number): P2 => { const dx = x - t[4], dy = (y - t[5]) * squat; return [hip[0] + dx * cos - dy * sin, hip[1] + dx * sin + dy * cos] }
  const back = on(t[6], t[7]), front = on(t[8], t[9]), neck = on(t[10], t[11])
  const grip: P2 = [(back[0] + front[0]) / 2 + p.h1x * PX, (back[1] + front[1]) / 2 - p.h1y * PX], blade = Math.PI / 2 - p.bat
  const low = away(grip, blade, S.bat[7] - S.bat[5])
  return { squat, hip, on, back, front, neck, grip, low, blade }
}
/** The middle of the blade: metres forwards and up from the root. */
export function bladeOf(p: Pose): P2 { const j = sideOn(p), q = away(j.grip, j.blade, S.bat[9] - S.bat[5]); return [q[0] / PX, -q[1] / PX] }
export function striker(c: Ctx, art: Puppets, p: Pose, { x, y, m, way = 1 }: Place, look = 1) {
  const j = sideOn(p), im = art.side.near, old = art.man.near, k = m / PX
  const at = (img: CanvasImageSource, r: Row, from: P2, angle: number, sx = 1, sy = 1) => {
    c.save(); c.translate(from[0], from[1]); c.rotate(angle); c.scale(sx, sy); c.drawImage(img, r[0]!, r[1]!, r[2]!, r[3]!, -r[4]!, -r[5]!, r[2]!, r[3]!); c.restore()
  }
  /** Drawn from joint to joint; a limb that points towards the viewer looks shorter. */
  const bone = (img: CanvasImageSource, r: Row, a: P2, b: P2, sx = 1) => at(img, r, a, Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(r[7]! - r[5]!, (r[6]! - r[4]!) * sx), sx, Math.hypot(b[0] - a[0], b[1] - a[1]) / size(r))
  const leg = (fx: number, fy: number, side: number) => {
    const top = j.on(S.torso[4] + side * 37, S.torso[5] + 4), sole: P2 = [fx * PX, -fy * PX], ankle: P2 = [sole[0], sole[1] - 46], air = clamp(fy / 0.2)
    const deep = clamp((0.96 - p.hip) / 0.16), knee: P2 = [lerp(top[0], ankle[0], 0.55) + side * (4 + 20 * deep), lerp(top[1], ankle[1], 0.5) - 4 * deep]
    bone(im, S.thigh, top, knee, side * 0.84)
    at(im, S.shoe, ankle, side * -0.06 * (1 - air) + air * 0.25, -side * 0.94, 0.9)
    bone(im, S.pad, knee, [ankle[0], ankle[1] + 6], 0.98)
  }
  const arm = (from: P2, to: P2, side: number) => bend(from, to, size(PARTS.man.upper), size(S.fore) * 0.92, side)
  const lead = arm(j.front, j.grip, 1), rear = arm(j.back, j.low, -1), bat = () => at(im, S.bat, j.grip, j.blade - Math.PI / 2)
  c.save(); c.translate(x, y); c.scale(k * (Math.abs(way) < 0.12 ? 0.12 : way), k)
  leg(p.f1x, p.f1y, -1); leg(p.f2x, p.f2y, 1)
  const over = Math.cos(p.bat) < -0.4 // held high, the bat is behind the helmet
  if (over) bat()
  at(im, S.torso, j.hip, p.lean, 1, j.squat)
  at(old, PARTS.man.head, j.neck, (p.lean * 0.5 + p.nod) * look, look, 1)
  bone(old, PARTS.man.upper, j.back, rear.mid, -1); bone(old, PARTS.man.upper, j.front, lead.mid)
  if (!over) bat()
  bone(im, S.fore, rear.mid, rear.end); bone(im, S.fore, lead.mid, lead.end, -1)
  c.restore()
}

/** A hand with real joints. `curl` 0 is a straight finger, 1 a closed one: index to little finger. `turn` 0 shows the palm, a quarter turn the thumb's side. */
export interface Hand { curl: readonly [number, number, number, number]; thumb: number; spread: number; turn: number }
const FINGERS = [
  { x: 0.031, y: 0.094, r: 0.0105, long: [0.046, 0.028, 0.021] }, { x: 0.0105, y: 0.099, r: 0.011, long: [0.051, 0.032, 0.022] },
  { x: -0.0105, y: 0.095, r: 0.0105, long: [0.047, 0.03, 0.022] }, { x: -0.03, y: 0.086, r: 0.009, long: [0.036, 0.022, 0.019] },
] as const
type P3 = readonly [number, number, number]
const mix3 = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]
const INK = '#3a2318', FLESH = '#f1c294', DUSK = '#d79f70'
/** Drawn from the wrist along +y, for the arm on the viewer's left. `unit` is pixels per metre. */
function hand(c: Ctx, unit: number, h: Hand) {
  const cos = Math.cos(h.turn), sin = Math.sin(h.turn), ink = 0.0021 * unit
  // Across (thumb side positive), along the fingers, out of the palm.
  const at = ([a, b, n]: P3): P3 => [(-a * cos + n * sin) * unit, b * unit, (a * sin + n * cos) * unit]
  /** Rounded bones, one outline around all of them. */
  const shape = (pts: readonly P3[], radii: readonly number[], shade: boolean) => {
    const q = pts.map(at), r = radii.map((v) => v * unit)
    const pass = (grow: number, color: string, dx = 0) => {
      c.fillStyle = color
      for (let i = 0; i < q.length; i++) {
        const a = q[i]!, ra = Math.max(0.1, r[i]! + grow)
        c.beginPath(); c.arc(a[0] + dx, a[1], ra, 0, 7); c.fill()
        const b = q[i + 1]
        if (!b) continue
        const rb = Math.max(0.1, r[i + 1]! + grow), d = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (d < 0.01) continue
        const nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d
        c.beginPath(); c.moveTo(a[0] + dx + nx * ra, a[1] + ny * ra); c.lineTo(b[0] + dx + nx * rb, b[1] + ny * rb); c.lineTo(b[0] + dx - nx * rb, b[1] - ny * rb); c.lineTo(a[0] + dx - nx * ra, a[1] - ny * ra); c.fill()
      }
    }
    pass(ink, INK); pass(0, shade ? DUSK : FLESH)
    if (shade) pass(-0.0022 * unit, FLESH, -0.0016 * unit)
    return q
  }
  const jobs: { z: number; draw: () => void }[] = []
  // Palm: the bones of the hand side by side, then the ball of the thumb.
  jobs.push({ z: 0, draw: () => {
    const bones: [P3, P3][] = FINGERS.map((f) => [[f.x * 0.62, 0.012, 0], [f.x, f.y - 0.006, 0]])
    for (const [grow, color] of [[ink, INK], [0, FLESH]] as const) for (const [a, b] of [...[-0.015, 0, 0.015].map((x): [P3, P3] => [[x, -0.04, 0], [x * 1.1, 0.02, 0]]), ...bones]) {
      const p = at(a), q = at(b); c.lineCap = 'round'; c.lineWidth = 0.027 * unit + grow * 2; c.strokeStyle = color; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke()
    }
    if (cos > 0.35) {
      c.strokeStyle = 'rgba(120,70,40,.75)'; c.lineWidth = ink * 0.7
      const crease = (a: P3, m: P3, b: P3) => { const [p, q, r] = [at(a), at(m), at(b)]; c.beginPath(); c.moveTo(p[0], p[1]); c.quadraticCurveTo(q[0], q[1], r[0], r[1]); c.stroke() }
      crease([0.036, 0.066, 0], [0.004, 0.06, 0], [0.006, 0.014, 0]); crease([0.03, 0.074, 0], [0, 0.06, 0], [-0.034, 0.058, 0])
    }
  } })
  FINGERS.forEach((f, i) => {
    const bent = h.curl[i]!, side = (1.4 - i) * 0.09 * h.spread * (1 - bent)
    const pts: P3[] = [[f.x, f.y - 0.012, 0]], turns = [bent * 1.4, bent * 1.75, bent * 1.05]
    let sum = 0, p = pts[0]!
    f.long.forEach((long, n) => { sum += turns[n]!; const l = long + (n ? 0 : 0.012); p = [p[0] + Math.sin(side) * l * Math.cos(sum), p[1] + Math.cos(side) * Math.cos(sum) * l, p[2] + Math.sin(sum) * l]; pts.push(p) })
    const radii = [f.r * 1.08, f.r * 1.04, f.r * 0.95, f.r * 0.8]
    const depth = (list: readonly P3[]) => list.reduce((s, q) => s + at(q)[2], 0) / list.length
    // A folded finger shows its first bone behind the two that lie on the palm.
    const cuts: [number, number][] = bent > 0.45 ? [[0, 1], [1, 3]] : [[0, 3]]
    for (const [a, b] of cuts) {
      const list = pts.slice(a, b + 1)
      jobs.push({ z: depth(list) + 0.01 * unit * (a + 1) + (sin > 0.5 ? 0 : 0.0001 * i), draw: () => {
        const q = shape(list, radii.slice(a, b + 1), true)
        if (cuts.length > 1) return
        // Creases of the joints
        c.strokeStyle = 'rgba(120,70,40,.7)'; c.lineWidth = ink * 0.6
        for (const n of [1, 2]) { const w = radii[n]! * unit * 0.6; c.beginPath(); c.moveTo(q[n]![0] - w, q[n]![1]); c.quadraticCurveTo(q[n]![0], q[n]![1] + w * 0.35, q[n]![0] + w, q[n]![1]); c.stroke() }
      } })
    }
  })
  const open: P3[] = [[0.02, 0.018, 0.004], [0.043, 0.047, 0.012], [0.057, 0.08, 0.014], [0.063, 0.105, 0.013]]
  const shut: P3[] = [[0.02, 0.02, 0.01], [0.043, 0.052, 0.022], [0.027, 0.078, 0.045], [-0.006, 0.076, 0.052]]
  const pts = open.map((a, i) => mix3(a, shut[i]!, h.thumb))
  jobs.push({ z: pts.reduce((s, q) => s + at(q)[2], 0) / 4 + 0.07 * unit * h.thumb + 0.012 * unit, draw: () => {
    shape(pts, [0.0165, 0.0145, 0.0118, 0.009], true)
    // The ball of the thumb belongs to the palm.
    if (cos > 0.35) { const a = at([0.012, 0.022, 0]); c.fillStyle = FLESH; c.beginPath(); c.arc(a[0], a[1], 0.0165 * unit, 0, 7); c.fill() }
  } })
  jobs.sort((a, b) => a.z - b.z).forEach((x) => x.draw())
}

/** The umpire looks at the viewer. Angles in radians away from the body, 0 hanging down; `fore` bends the elbow further. */
export interface Signal { left: number; leftFore: number; leftHand: Hand; right: number; rightFore: number; rightHand: Hand; nod: number }
export function umpire(c: Ctx, art: Puppets, x: number, y: number, tall: number, s: Signal) {
  const im = art.umpire.near, t = PARTS.umpire, k = tall / t.body[3]
  const arm = (upper: Row, fore: Row, px: number, py: number, a: number, b: number, h: Hand, way: number) => {
    const long = upper[7]! - upper[5]!
    c.save(); c.translate(px - t.body[4], py - t.body[5]); c.rotate(a)
    c.drawImage(im, upper[0]!, upper[1]!, upper[2]!, upper[3]!, -upper[4]!, -upper[5]!, upper[2]!, upper[3]!)
    c.translate(0, long); c.rotate(b)
    c.save(); c.translate(0, fore[7]! - fore[5]! + 9); c.scale(way, 1); hand(c, 395, h); c.restore()
    c.drawImage(im, fore[0]!, fore[1]!, fore[2]!, fore[3]!, -fore[4]!, -fore[5]!, fore[2]!, fore[3]!); c.restore()
  }
  c.save(); c.translate(x, y); c.scale(k, k * (1 - s.nod * 0.012))
  c.drawImage(im, t.body[0], t.body[1], t.body[2], t.body[3], -t.body[4], -t.body[5], t.body[2], t.body[3])
  arm(t.upper, t.fore, t.body[6], t.body[7], s.left, s.leftFore, s.leftHand, 1)
  arm(t.upper2, t.fore2, t.body[8], t.body[9], -s.right, -s.rightFore, s.rightHand, -1)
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
