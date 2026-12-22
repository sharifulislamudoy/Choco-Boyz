import { allowedDismissals, availableBatters, bowlerBlockedReason, bowlingPlayers, currentInnings, other, replay } from './engine'
import type { BallInput, EventBody, Extra, MatchEvent, MatchSetup } from './types'

/** Small seeded random generator, so a simulated match can be repeated. */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Plays a complete random but valid match. Used by the property test and by the demo data. */
export function simulateMatch(setup: MatchSetup, seed: number): MatchEvent[] {
  const rand = rng(seed)
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)]!
  const events: MatchEvent[] = []
  let n = 0
  for (let guard = 0; guard < 5000; guard++) {
    const s = replay(setup, events)
    if (s.phase === 'finished') return events
    const inn = currentInnings(s)
    let body: EventBody
    if (s.phase === 'start_innings') {
      const side = s.next!.batting
      const bat = [...setup.teams[side].players].sort(() => rand() - 0.5)
      const bowl = setup.teams[other(side)].players.filter((p) => p !== bat[0] && p !== bat[1])
      body = { type: 'innings_start', batting: side, striker: bat[0]!, nonStriker: bat[1]!, bowler: pick(bowl) }
    } else if (s.phase === 'tie_decision') body = { type: 'tie_decision', choice: rand() < 0.5 ? 'tie' : 'super_over' }
    else if (s.phase === 'new_batter') body = { type: 'batter', player: pick(availableBatters(s, inn!)) }
    else if (s.phase === 'new_bowler') {
      const team = bowlingPlayers(s, inn!).filter((p) => p !== inn!.striker && p !== inn!.nonStriker)
      const free = team.filter((p) => !bowlerBlockedReason(s, inn!, p))
      body = free.length ? { type: 'bowler', player: pick(free) } : { type: 'bowler', player: pick(team), override: true }
    } else {
      const roll = rand()
      const extra: Extra = roll < 0.06 ? 'wide' : roll < 0.09 ? 'noball' : roll < 0.11 ? 'bye' : 'none'
      const runs = extra === 'bye' ? pick([1, 2, 4]) : extra === 'wide' ? pick([0, 0, 0, 1, 4]) : pick([0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6])
      const ball: BallInput = { extra, runs, boundary: runs === 4 || runs === 6 }
      if (extra === 'noball') ball.noBallRunsAs = rand() < 0.85 ? 'bat' : 'bye'
      if (rand() < 0.03 && extra === 'none') ball.bouncer = true
      const willBeNoBall = ball.bouncer && inn!.bouncersThisOver >= setup.rules.bouncerLimit
      if (rand() < 0.09 && !willBeNoBall) {
        const legal = allowedDismissals(extra, inn!.freeHit, setup.rules)
        const common = legal.filter((k) => k !== 'hit_twice' && k !== 'obstructing')
        const kinds = common.length && rand() < 0.96 ? common : legal
        const kind = pick(kinds)
        const fielders = bowlingPlayers(s, inn!).filter((p) => p !== inn!.striker && p !== inn!.nonStriker)
        const out = kind === 'run_out' && inn!.nonStriker && rand() < 0.4 ? inn!.nonStriker : inn!.striker!
        if (kind !== 'run_out') { ball.runs = 0; ball.boundary = false }
        else { ball.runs = pick([0, 0, 1]); ball.boundary = false }
        ball.wicket = { kind, out }
        if (kind === 'caught' || kind === 'run_out' || kind === 'stumped') ball.wicket.fielders = [pick(fielders)]
        if (kind === 'run_out') ball.wicket.nextToFace = rand() < 0.5 ? 'new' : 'survivor'
      }
      body = rand() < 0.004 ? { type: 'swap' } : { type: 'ball', ...ball }
      if (body.type === 'swap' && !inn!.nonStriker) continue
    }
    events.push({ ...body, id: `sim-${seed}-${n++}` })
  }
  throw new Error('Simulation did not finish')
}
