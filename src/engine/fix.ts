import type { Career } from './stats'
import type { PlayerId } from './types'

/** Career figures that can be put right by hand, in the order of the form. */
export const COUNTS = [
  'matches', 'innings', 'notOuts', 'runs', 'balls', 'fours', 'sixes', 'thirties', 'fifties', 'hundreds', 'ducks',
  'ballsBowled', 'conceded', 'wickets', 'maidens', 'hatTricks', 'catches', 'stumpings', 'runOuts', 'potm',
] as const
export type Count = (typeof COUNTS)[number]
type Highest = Career['highest']
type Best = Career['best']

/**
 * Kept as the difference from what the matches say, so that later matches still add up.
 * For the two records, `was` is what the matches said at that moment: a better one afterwards replaces the correction.
 */
export interface StatFix {
  add: Partial<Record<Count, number>>
  highest?: { to: NonNullable<Highest>; was: Highest }
  best?: { to: NonNullable<Best>; was: Best }
}
export type Figures = Record<Count, number> & { highest: Highest; best: Best }

export const emptyCareer = (id: PlayerId): Career => ({
  id, matches: 0, wins: 0, innings: 0, notOuts: 0, runs: 0, balls: 0, highest: null, fours: 0, sixes: 0,
  thirties: 0, fifties: 0, hundreds: 0, ducks: 0, ballsBowled: 0, conceded: 0, wickets: 0, maidens: 0,
  hatTricks: 0, best: null, catches: 0, stumpings: 0, runOuts: 0, potm: 0,
  points: { overall: 0, batting: 0, bowling: 0, fielding: 0 }, form: [],
})

const higher = (a: Highest, b: Highest) => !!a && (!b || a.runs > b.runs || (a.runs === b.runs && !a.out && b.out))
const better = (a: Best, b: Best) => !!a && (!b || a.wickets > b.wickets || (a.wickets === b.wickets && a.runs < b.runs))
const sameHigh = (a: Highest, b: Highest) => a?.runs === b?.runs && a?.out === b?.out
const sameBest = (a: Best, b: Best) => a?.wickets === b?.wickets && a?.runs === b?.runs

export function applyFix(c: Career, fix: StatFix | null | undefined): Career {
  if (!fix) return c
  const out = { ...c }
  for (const k of COUNTS) out[k] = Math.max(0, c[k] + (fix.add[k] ?? 0))
  if (fix.highest && (sameHigh(c.highest, fix.highest.was) || !higher(c.highest, fix.highest.to))) out.highest = fix.highest.to
  if (fix.best && (sameBest(c.best, fix.best.was) || !better(c.best, fix.best.to))) out.best = fix.best.to
  return out
}

/** What has to be stored so that `c`, the figures from the matches, reads as `want`. Null when nothing differs. */
export function makeFix(c: Career, want: Figures): StatFix | null {
  const fix: StatFix = { add: {} }
  for (const k of COUNTS) if (want[k] !== c[k]) fix.add[k] = want[k] - c[k]
  if (want.highest && !sameHigh(want.highest, c.highest)) fix.highest = { to: want.highest, was: c.highest }
  if (want.best && !sameBest(want.best, c.best)) fix.best = { to: want.best, was: c.best }
  return Object.keys(fix.add).length || fix.highest || fix.best ? fix : null
}
