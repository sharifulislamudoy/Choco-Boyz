/** Fire, smoke and sparks. Soft noise puffs are painted once, then moved, grown and cooled. */
type Ctx = CanvasRenderingContext2D
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a))
export const noise = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s) }

const SIZE = 128
const KINDS = 4
/** From white-hot to smoke: [edge colour, core colour]. */
const HEAT: [number[], number[]][] = [
  [[255, 132, 20], [255, 250, 220]], [[206, 58, 4], [255, 214, 92]], [[92, 20, 4], [255, 134, 24]], [[24, 10, 7], [168, 46, 10]], [[9, 7, 7], [66, 54, 48]],
]
const puffs: HTMLCanvasElement[][] = []

function field(seed: number) {
  const grid = Float32Array.from({ length: 4096 }, (_, i) => noise(i + seed * 5000))
  const at = (x: number, y: number) => grid[((y & 63) << 6) | (x & 63)]!
  const soft = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
    return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v
  }
  const out = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    let n = 0
    for (let o = 0, f = 3.2 / SIZE, a = 0.5; o < 5; o++, f *= 2.1, a *= 0.52) n += Math.abs(soft(x * f + o * 9, y * f + o * 5) * 2 - 1) * a
    const d = Math.hypot(x / SIZE - 0.5, y / SIZE - 0.5) * 2
    // Billows are bright where the folded noise is low, with dark creases between them.
    out[y * SIZE + x] = clamp((1 - d * d) * 1.5 - n * 1.55 + 0.16)
  }
  return out
}

/** Paints one texture per call, so that a slow phone never stalls; true when all are ready. */
const fields: Float32Array[] = []
export function prepareBlast(): boolean {
  if (fields.length < KINDS) { fields.push(field(fields.length + 1)); return false }
  if (puffs.length < HEAT.length) { puffs.push(paint(puffs.length)); return false }
  return true
}
function paint(h: number) {
  const [edge, core] = HEAT[h]!
  return fields.map((f) => {
    const el = document.createElement('canvas')
    el.width = el.height = SIZE
    const c = el.getContext('2d')!
    const im = c.createImageData(SIZE, SIZE)
    f.forEach((v, i) => {
      const k = clamp(v * 1.15) ** 1.35
      for (let ch = 0; ch < 3; ch++) im.data[i * 4 + ch] = edge[ch]! + (core[ch]! - edge[ch]!) * k
      im.data[i * 4 + 3] = 255 * clamp(v * 2.3) * (h === 4 ? 0.85 : 1)
    })
    c.putImageData(im, 0, 0)
    return el
  })
}

function puff(c: Ctx, heat: number, kind: number, x: number, y: number, r: number, turn: number, alpha: number) {
  if (alpha < 0.01 || r < 1) return
  c.save()
  c.globalAlpha = alpha
  c.translate(x, y)
  c.rotate(turn)
  c.drawImage(puffs[heat]![kind % KINDS]!, -r, -r, r * 2, r * 2)
  c.restore()
}

/** `t` is seconds since the bat met the ball; the page underneath is fully open at `len`. */
export function drawBlast(c: Ctx, w: number, h: number, t: number, len: number, x: number, y: number, unit: number) {
  while (!prepareBlast()) { /* normally ready long before */ }
  const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
  const open = seg(t, 0.42, len)

  // Shock wave running over the ground
  const ring = seg(t, 0.02, 0.4)
  if (ring > 0 && ring < 1) {
    const r = unit * 0.2 + (1 - (1 - ring) ** 2.4) * far * 0.95
    c.save()
    c.globalCompositeOperation = 'lighter'
    const g = c.createRadialGradient(x, y, r * 0.78, x, y, r)
    g.addColorStop(0, 'rgba(255,190,110,0)'); g.addColorStop(0.86, `rgba(255,214,150,${0.12 * (1 - ring)})`); g.addColorStop(0.95, `rgba(255,248,230,${0.26 * (1 - ring)})`); g.addColorStop(1, 'rgba(255,248,230,0)')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    c.restore()
  }

  // Each puff is thrown out fast, slows in the air, swells, cools from white to red, then turns into smoke.
  const COUNT = 120
  for (const pass of [0, 1] as const) {
    for (let i = 0; i < COUNT; i++) {
      const born = noise(i + 3) * 0.1 + (i / COUNT) * 0.1
      const age = t - born
      if (age <= 0) continue
      const reach = (0.08 + 0.98 * (i / COUNT) ** 0.75) * far
      const go = 1 - Math.exp(-age * (5.2 + noise(i + 70) * 3))
      const a = noise(i * 1.7) * Math.PI * 2
      const px = x + Math.cos(a) * reach * go
      const py = y + Math.sin(a) * reach * go * 0.92 - age * age * h * 0.1
      const r = (unit * 0.15 + far * 0.27 * go) * (0.62 + noise(i + 30) * 0.6)
      const heat = age * (4.3 + noise(i + 50) * 3.4) + noise(i + 140) * 0.5
      const kind = i % KINDS, turn = noise(i + 11) * 6 + age * (noise(i + 90) - 0.5) * 2.2
      if (pass === 0) puff(c, 4, kind, px, py - r * 0.12, r * 1.16, turn, seg(heat, 0.5, 1.8) * (1 - open ** 1.4) * 0.95)
      else {
        const step = Math.min(3, Math.floor(heat)), next = clamp(heat - step)
        const fade = 1 - seg(heat, 2.6, 4.6)
        puff(c, step, kind, px, py, r, turn, fade * (step === 3 ? 1 : 1 - next * 0.6))
        if (step < 3) puff(c, step + 1, kind, px, py, r * 1.03, turn, fade * next)
      }
    }
  }

  // White-hot heart and the light it throws
  const core = (1 - seg(t, 0, 0.42)) ** 1.3
  if (core > 0) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    const r = unit * 0.5 + far * 0.95 * (1 - Math.exp(-t * 9))
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, `rgba(255,250,230,${core})`); g.addColorStop(0.22, `rgba(255,214,120,${core * 0.8})`); g.addColorStop(0.55, `rgba(255,120,24,${core * 0.35})`); g.addColorStop(1, 'rgba(255,80,0,0)')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    c.restore()
  }

  // The fire burns open and the page shows through.
  if (open > 0) {
    c.save()
    c.globalCompositeOperation = 'destination-out'
    const r = open ** 1.35 * far * 1.5
    const g = c.createRadialGradient(x, y, 0, x, y, Math.max(1, r))
    g.addColorStop(0, '#000'); g.addColorStop(0.62, '#000'); g.addColorStop(1, 'transparent')
    c.fillStyle = g; c.fillRect(0, 0, w, h)
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + noise(i) * 0.4
      puff(c, 0, i, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, r * (0.24 + noise(i + 5) * 0.26), i + t, 1)
    }
    c.globalAlpha = seg(open, 0.72, 1)
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h)
    c.restore()
  }

  // Sparks fly on over the page
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.lineCap = 'round'
  for (let i = 0; i < 90; i++) {
    const a = noise(i + 200) * Math.PI * 2, v = 0.3 + noise(i + 300) * 1.15
    const at = (s: number) => { const d = (1 - Math.exp(-s * (3 + noise(i + 400) * 2.5))) * far * v; return [x + Math.cos(a) * d, y + Math.sin(a) * d + s * s * h * 0.42] as const }
    const life = 1 - seg(t, 0.35 + noise(i + 500) * 0.35, 0.7 + noise(i + 500) * 0.45)
    if (life <= 0) continue
    const p = at(t), q = at(Math.max(0, t - 0.035))
    c.beginPath(); c.moveTo(q[0], q[1]); c.lineTo(p[0], p[1])
    c.lineWidth = unit * (0.006 + noise(i + 600) * 0.014)
    c.strokeStyle = `rgba(255,${170 + Math.round(noise(i + 9) * 70)},${70 + Math.round(noise(i + 19) * 80)},${life})`
    c.stroke()
  }
  c.restore()
}
