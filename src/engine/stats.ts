import { POINTS } from './points.config'
import { type MatchState, type PlayerId, type Side, SUBSTITUTE } from './types'

/** One player's figures. For a common player, both innings are added together. */
export interface PlayerLine {
  id: PlayerId
  sides: Side[]
  innings: number
  notOuts: number
  runs: number
  balls: number
  fours: number
  sixes: number
  scores: { runs: number; out: boolean }[]
  ducks: number
  ballsBowled: number
  conceded: number
  wickets: number
  maidens: number
  hatTricks: number
  bowlingInnings: { wickets: number; runs: number }[]
  catches: number
  stumpings: number
  runOuts: number
  sharedRunOuts: number
  batting: number
  bowling: number
  fielding: number
  potm: boolean
  total: number
}

const emptyLine = (id: PlayerId, sides: Side[]): PlayerLine => ({
  id, sides, innings: 0, notOuts: 0, runs: 0, balls: 0, fours: 0, sixes: 0, scores: [], ducks: 0, ballsBowled: 0,
  conceded: 0, wickets: 0, maidens: 0, hatTricks: 0, bowlingInnings: [], catches: 0, stumpings: 0, runOuts: 0,
  sharedRunOuts: 0, batting: 0, bowling: 0, fielding: 0, potm: false, total: 0,
})

/** Super Over figures are deliberately left out. */
export function matchLines(s: MatchState): PlayerLine[] {
  const lines = new Map<PlayerId, PlayerLine>()
  s.setup.teams.forEach((t, side) =>
    t.players.forEach((p) => {
      const l = lines.get(p)
      if (l) l.sides.push(side as Side)
      else lines.set(p, emptyLine(p, [side as Side]))
    }),
  )
  for (const inn of s.innings) {
    if (inn.superOver) continue
    for (const b of inn.batters) {
      const l = lines.get(b.id)
      if (!l) continue
      const out = b.status === 'out'
      const facedNothing = b.dismissal?.kind === 'timed_out'
      if (!facedNothing) l.innings++
      if (!out) l.notOuts++
      l.runs += b.runs
      l.balls += b.balls
      l.fours += b.fours
      l.sixes += b.sixes
      if (!facedNothing) l.scores.push({ runs: b.runs, out })
      const duck = out && b.runs === 0 && !facedNothing
      if (duck) l.ducks++
      l.batting += b.runs * POINTS.run + b.fours * POINTS.fourBonus + b.sixes * POINTS.sixBonus + (duck ? POINTS.duck : 0)
        + (b.runs >= 100 ? POINTS.hundred : b.runs >= 50 ? POINTS.fifty : b.runs >= 30 ? POINTS.thirty : 0)
      if (b.dismissal && out) {
        const { kind, fielders } = b.dismissal
        for (const f of new Set(fielders)) {
          const fl = f === SUBSTITUTE ? undefined : lines.get(f)
          if (!fl) continue
          if (kind === 'caught' || kind === 'caught_bowled') { fl.catches++; fl.fielding += POINTS.catch }
          else if (kind === 'stumped') { fl.stumpings++; fl.fielding += POINTS.stumping }
          else if (kind === 'run_out') {
            if (new Set(fielders).size > 1) { fl.sharedRunOuts++; fl.fielding += POINTS.sharedRunOut }
            else { fl.runOuts++; fl.fielding += POINTS.runOut }
          }
        }
      }
    }
    for (const b of inn.bowlers) {
      const l = lines.get(b.id)
      if (!l) continue
      l.ballsBowled += b.balls
      l.conceded += b.runs
      l.wickets += b.wickets
      l.maidens += b.maidens
      l.hatTricks += b.hatTricks
      l.bowlingInnings.push({ wickets: b.wickets, runs: b.runs })
      l.bowling += b.wickets * POINTS.wicket + b.maidens * POINTS.maiden
        + (b.wickets >= 5 ? POINTS.fiveWickets : b.wickets >= 3 ? POINTS.threeWickets : 0)
    }
  }
  const all = [...lines.values()]
  for (const l of all) l.total = l.batting + l.bowling + l.fielding
  const award = playerOfMatch(s, all)
  if (award) {
    const l = lines.get(award)
    if (l) { l.potm = true; l.total += POINTS.playerOfMatch }
  }
  return all
}

/** Always from the winning side: the scorer's choice, or the highest points. After a tie, anyone. Level: more runs. */
function playerOfMatch(s: MatchState, lines: PlayerLine[]): PlayerId | null {
  if (s.phase !== 'finished' || !s.result || s.result.type === 'no_result') return null
  const able = potmCandidates(s, lines)
  // A choice made before this rule existed, or before a correction changed the winner, no longer counts.
  if (able.some((l) => l.id === s.potm)) return s.potm
  return able.sort((a, b) => b.total - a.total || b.runs - a.runs || a.id.localeCompare(b.id))[0]?.id ?? null
}

export function potmCandidates(s: MatchState, lines: PlayerLine[]): PlayerLine[] {
  const w = s.result?.winner ?? null
  return lines.filter((l) => w === null || l.sides.includes(w))
}

/** From either team. Batting: most runs, then fewer balls. Bowling: most wickets, then fewer runs, then more balls. */
export function bestPlayers(lines: PlayerLine[]): { batter: PlayerLine | null; bowler: PlayerLine | null } {
  return {
    batter: lines.filter((l) => l.runs > 0).sort((a, b) => b.runs - a.runs || a.balls - b.balls || a.id.localeCompare(b.id))[0] ?? null,
    bowler: lines.filter((l) => l.wickets > 0).sort((a, b) => b.wickets - a.wickets || a.conceded - b.conceded || b.ballsBowled - a.ballsBowled || a.id.localeCompare(b.id))[0] ?? null,
  }
}

export interface Career {
  id: PlayerId
  matches: number
  wins: number
  innings: number
  notOuts: number
  runs: number
  balls: number
  highest: { runs: number; out: boolean } | null
  fours: number
  sixes: number
  thirties: number
  fifties: number
  hundreds: number
  ducks: number
  ballsBowled: number
  conceded: number
  wickets: number
  maidens: number
  hatTricks: number
  best: { wickets: number; runs: number } | null
  catches: number
  stumpings: number
  runOuts: number
  potm: number
  points: { overall: number; batting: number; bowling: number; fielding: number }
  form: { matchId: string; points: number; runs: number; wickets: number }[]
}

export interface FinishedMatch { id: string; date: number; state: MatchState }

export function careers(matches: FinishedMatch[]): Map<PlayerId, Career> {
  const out = new Map<PlayerId, Career>()
  for (const m of [...matches].sort((a, b) => a.date - b.date)) {
    if (m.state.phase !== 'finished' || !m.state.innings.length) continue
    for (const l of matchLines(m.state)) {
      let c = out.get(l.id)
      if (!c) {
        c = {
          id: l.id, matches: 0, wins: 0, innings: 0, notOuts: 0, runs: 0, balls: 0, highest: null, fours: 0, sixes: 0,
          thirties: 0, fifties: 0, hundreds: 0, ducks: 0, ballsBowled: 0, conceded: 0, wickets: 0, maidens: 0,
          hatTricks: 0, best: null, catches: 0, stumpings: 0, runOuts: 0, potm: 0,
          points: { overall: 0, batting: 0, bowling: 0, fielding: 0 }, form: [],
        }
        out.set(l.id, c)
      }
      c.matches++
      const w = m.state.result?.winner
      if (w !== null && w !== undefined && l.sides.length === 1 && l.sides[0] === w) c.wins++
      for (const k of ['innings', 'notOuts', 'runs', 'balls', 'fours', 'sixes', 'ducks', 'ballsBowled', 'conceded', 'wickets', 'maidens', 'hatTricks', 'catches', 'stumpings'] as const) c[k] += l[k]
      c.runOuts += l.runOuts + l.sharedRunOuts
      if (l.potm) c.potm++
      for (const sc of l.scores) {
        if (!c.highest || sc.runs > c.highest.runs || (sc.runs === c.highest.runs && !sc.out)) c.highest = sc
        if (sc.runs >= 100) c.hundreds++
        else if (sc.runs >= 50) c.fifties++
        else if (sc.runs >= 30) c.thirties++
      }
      for (const b of l.bowlingInnings)
        if (!c.best || b.wickets > c.best.wickets || (b.wickets === c.best.wickets && b.runs < c.best.runs)) c.best = b
      c.points.overall += l.total
      c.points.batting += l.batting
      c.points.bowling += l.bowling
      c.points.fielding += l.fielding
      c.form.push({ matchId: m.id, points: l.total, runs: l.runs, wickets: l.wickets })
    }
  }
  return out
}

export type Board = 'overall' | 'batting' | 'bowling' | 'fielding'
export interface RankRow { id: PlayerId; rank: number; points: number; perMatch: number; matches: number; move: number | null; career: Career }

function order(matches: FinishedMatch[], board: Board) {
  return [...careers(matches).values()]
    .map((career) => ({ id: career.id, career, points: career.points[board], matches: career.matches, perMatch: career.points[board] / career.matches }))
    .sort((a, b) => b.points - a.points || b.perMatch - a.perMatch || a.matches - b.matches || a.id.localeCompare(b.id))
}

/** `move` is places gained since the previous match; null for a new entry. */
export function rankings(matches: FinishedMatch[], board: Board): RankRow[] {
  const sorted = [...matches].sort((a, b) => a.date - b.date)
  const before = new Map(order(sorted.slice(0, -1), board).map((r, i) => [r.id, i + 1]))
  return order(sorted, board).map((r, i) => {
    const was = before.get(r.id)
    return { ...r, rank: i + 1, move: was === undefined ? null : was - (i + 1) }
  })
}
