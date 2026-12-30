import { describe, expect, it } from 'vitest'
import { type Clip, drawLive, entersAt, HIT, type How, lengthOf, type LiveArt, tellAt, WIPE } from './film'

const HOWS: How[] = ['bowled', 'caught', 'returned', 'struck', 'stumped', 'run_out', 'other']
const CLIPS: Clip[] = [
  { kind: 'dot' }, { kind: 'wide' }, { kind: 'four' }, { kind: 'six' }, { kind: 'runs', runs: 1 }, { kind: 'runs', runs: 3 },
  ...HOWS.flatMap((how) => [{ kind: 'out', how, duck: false }, { kind: 'out', how, duck: true, next: true }] as const),
]
/** A canvas that only checks that every number it gets is a real one. */
function paper() {
  let drawn = 0
  const gradient = { addColorStop() {} }
  const c = new Proxy({} as Record<string, unknown>, {
    get: (own, name) => (name in own ? own[name as string] : (...args: unknown[]) => {
      for (const a of args) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${String(name)}(${args.join()})`)
      if (name === 'drawImage') drawn++
      if (name === 'measureText') return { width: 50 }
      if (String(name).startsWith('create')) return gradient
      return undefined
    }),
    set: (own, name, v) => { own[name as string] = v; return true },
  })
  return { c: c as unknown as CanvasRenderingContext2D, drawn: () => drawn }
}
const im = {} as HTMLImageElement, both = { near: im, far: im }
const art = { stadium: im, man: both, side: both, field: both, umpire: both, duck: both } as LiveArt

describe('live films', () => {
  it.each(CLIPS.map((x) => [JSON.stringify(x), x] as const))('%s draws at every moment', (_, clip) => {
    const { c, drawn } = paper()
    for (let t = -WIPE; t < lengthOf(clip) + WIPE; t += 1 / 30) {
      const before = drawn()
      for (const [w, h] of [[360, 225], [1100, 550]] as const) drawLive(c, art, w, h, clip, t)
      expect(drawn()).toBeGreaterThan(before)
    }
  })
  it.each(CLIPS.map((x) => [JSON.stringify(x), x] as const))('%s tells its result after the hit and before the end', (_, clip) => {
    expect(tellAt(clip)).toBeGreaterThan(HIT)
    expect(tellAt(clip)).toBeLessThan(lengthOf(clip))
  })
  it('brings the next batter in only when there is one', () => {
    const out = { kind: 'out', how: 'bowled', duck: false } as const
    expect(entersAt(out)).toBeNull()
    expect(entersAt({ ...out, next: true })).toBe(lengthOf(out))
    expect(lengthOf({ ...out, next: true })).toBeGreaterThan(lengthOf(out))
  })
})
