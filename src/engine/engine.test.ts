import { describe, expect, it } from 'vitest'
import {
  type BallInput, type EventBody, type MatchEvent, type MatchSetup, type Rules,
  allowedDismissals, bowlerBlockedReason, canApply, currentInnings, DEFAULT_RULES, defaultMaxOvers, editEvent,
  applyFix, bestPlayers, changeBowler, emptyCareer, makeFix, changeStriker, exchangeBatters, exchangeBowlers, insertBefore, matchLines, rankings, replay, totalExtras, undo,
} from './index'
import { commentary } from '../lib/commentary'
import { simulateMatch } from './simulate'

const team = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i + 1}`)
function setup(rules: Partial<Rules> = {}, size = 6): MatchSetup {
  return {
    teams: [
      { name: 'Alpha', color: '#fff', players: ['A', 'B', ...team('a', size - 2)] },
      { name: 'Beta', color: '#000', players: team('b', size) },
    ],
    rules: { ...DEFAULT_RULES, ...rules },
    toss: { winner: 0, decision: 'bat' },
    battingFirst: 0,
  }
}
let n = 0
const ev = (body: EventBody): MatchEvent => ({ ...body, id: `e${n++}` })
const ball = (runs = 0, more: Partial<BallInput> = {}) =>
  ev({ type: 'ball', extra: 'none', runs, boundary: runs === 4 || runs === 6, ...more })
const wide = (runs = 0, more: Partial<BallInput> = {}) => ball(runs, { extra: 'wide', ...more })
const nb = (runs = 0, more: Partial<BallInput> = {}) => ball(runs, { extra: 'noball', noBallRunsAs: 'bat', ...more })
const start = () => ev({ type: 'innings_start', batting: 0, striker: 'A', nonStriker: 'B', bowler: 'b1' })
const chase = () => ev({ type: 'innings_start', batting: 1, striker: 'b1', nonStriker: 'b2', bowler: 'A' })
const run = (events: MatchEvent[], s = setup()) => {
  const state = replay(s, events)
  expect(state.issues).toEqual([])
  const inn = currentInnings(state)!
  return { state, inn, bat: (id: string) => inn.batters.find((b) => b.id === id)!, bowl: (id: string) => inn.bowlers.find((b) => b.id === id)! }
}
const dots = (k: number) => Array.from({ length: k }, () => ball())

describe('required scoring cases', () => {
  it('1. mixed over with a wide and a no-ball', () => {
    const r = run([start(), ball(1), ball(4), wide(), ball(), ball(6), nb(4), ball(2), ball()])
    expect(r.inn.runs).toBe(19)
    expect(r.inn.legalBalls).toBe(6)
    expect(r.bat('A')).toMatchObject({ runs: 1, balls: 1 })
    expect(r.bat('B')).toMatchObject({ runs: 16, balls: 6, fours: 2, sixes: 1 })
    expect(totalExtras(r.inn)).toBe(2)
    expect(r.bowl('b1')).toMatchObject({ balls: 6, maidens: 0, runs: 19, wickets: 0 })
    expect(r.inn.striker).toBe('A')
    expect(r.state.phase).toBe('new_bowler')
  })

  it('2. wide plus one run', () => {
    const r = run([start(), wide(1)])
    expect(r.inn).toMatchObject({ runs: 2, legalBalls: 0, striker: 'B' })
    expect(r.inn.extras.wides).toBe(2)
    expect(r.bat('A').balls).toBe(0)
  })

  it('3. four leg byes', () => {
    const r = run([start(), ball(4, { extra: 'legbye' })], setup({ legByes: true }))
    expect(r.inn).toMatchObject({ runs: 4, striker: 'A' })
    expect(r.bowl('b1').runs).toBe(0)
    expect(r.bat('A')).toMatchObject({ runs: 0, balls: 1, fours: 0 })
  })

  it('4. caught on the last ball of the over', () => {
    const r = run([start(), ...dots(5), ball(0, { wicket: { kind: 'caught', out: 'A', fielders: ['b3'] } }), ev({ type: 'batter', player: 'a1' })])
    expect(r.bowl('b1').wickets).toBe(1)
    expect(matchLines(r.state).find((l) => l.id === 'b3')!.catches).toBe(1)
    expect(r.inn.striker).toBe('B')
    expect(r.inn.nonStriker).toBe('a1')
  })

  it('5. run out on a no-ball', () => {
    const r = run([start(), nb(0, { wicket: { kind: 'run_out', out: 'B', fielders: ['b2'] } })])
    expect(r.inn).toMatchObject({ wickets: 1, legalBalls: 0, freeHit: true })
    expect(r.bowl('b1').wickets).toBe(0)
  })

  it('6. free hit carries over a wide', () => {
    expect(run([start(), nb(), wide()]).inn.freeHit).toBe(true)
    expect(run([start(), nb(), wide(), ball()]).inn.freeHit).toBe(false)
  })

  it('7. a single off the last ball keeps the strike', () => {
    expect(run([start(), ...dots(5), ball(1)]).inn.striker).toBe('A')
  })

  it('8. a wide wins the match', () => {
    const first = [start(), ...Array.from({ length: 6 }, () => ball(6)), ev({ type: 'bowler', player: 'b2' }), ball(4), ball(4), ev({ type: 'end_innings' })]
    const wk = (out: string, next: string) => [ball(0, { wicket: { kind: 'bowled', out } }), ev({ type: 'batter', player: next })]
    const second = [chase(), ...Array.from({ length: 6 }, () => ball(6)), ev({ type: 'bowler', player: 'B' }), ball(6), ball(2)]
    const s = replay(setup(), [...first, ...second])
    const striker = currentInnings(s)!.striker!
    const rest = [...wk(striker, 'b3'), ...wk('b3', 'b4'), ...wk('b4', 'b5')]
    const at44 = run([...first, ...second, ...rest])
    expect(at44.inn).toMatchObject({ runs: 44, wickets: 3, target: 45 })
    const won = run([...first, ...second, ...rest, wide()])
    expect(won.state.phase).toBe('finished')
    expect(won.state.result).toMatchObject({ winner: 1, type: 'wickets', margin: 2 })
  })

  it('9. undo across the innings break', () => {
    const s = setup({ overs: 1 })
    const first = [start(), ...dots(5), ball(2)]
    expect(replay(s, undo([...first, chase()]))).toEqual(replay(s, first))
    const back = replay(s, undo(first))
    expect(back.phase).toBe('ball')
    expect(back).toEqual(replay(s, first.slice(0, -1)))
  })

  it('10. caught and bowled', () => {
    const r = run([start(), ball(0, { wicket: { kind: 'caught_bowled', out: 'A' } })])
    expect(matchLines(r.state).find((l) => l.id === 'b1')).toMatchObject({ wickets: 1, catches: 1 })
  })

  it('11. editing an early ball recalculates strike and stats', () => {
    const events = [start(), ball(0), ball(4), ball(1)]
    const before = run(events)
    expect(before.bat('A').runs).toBe(5)
    const after = run(editEvent(events, events[1]!.id, { type: 'ball', extra: 'none', runs: 1 }, 'x'))
    expect(after.bat('A').runs).toBe(1)
    expect(after.bat('B').runs).toBe(5)
    expect(after.inn).toMatchObject({ runs: 6, striker: 'A' })
  })

  it('12. one bounce per over, the second is a no-ball', () => {
    const high = () => ball(0, { bouncer: true })
    expect(run([start(), high()]).inn).toMatchObject({ runs: 0, legalBalls: 1, bouncersThisOver: 1, freeHit: false })
    const two = run([start(), high(), high()])
    expect(two.inn).toMatchObject({ runs: 1, legalBalls: 1, freeHit: true })
    const next = run([start(), high(), high(), ...dots(5), ev({ type: 'bowler', player: 'b2' }), high()])
    expect(next.inn).toMatchObject({ runs: 1, legalBalls: 7, freeHit: false })
  })

  it('13. random matches balance and replay identically', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const size = 2 + (seed % 7)
      const s = setup({ overs: 1 + (seed % 6), lastBatterAlone: seed % 2 === 0, lbw: seed % 3 === 0 }, size)
      if (seed % 5 === 0 && size > 2) s.teams[1].players.push('A') // common player
      const events = simulateMatch(s, seed)
      const state = replay(s, events)
      expect(state.issues).toEqual([])
      expect(state.phase).toBe('finished')
      expect(replay(s, structuredClone(events))).toEqual(state)
      for (const inn of state.innings) {
        const bat = inn.batters.reduce((t, b) => t + b.runs, 0)
        expect(inn.runs).toBe(bat + totalExtras(inn))
        const { byes, legByes, penalty } = inn.extras
        expect(inn.bowlers.reduce((t, b) => t + b.runs, 0)).toBe(inn.runs - byes - legByes - penalty)
        expect(inn.bowlers.reduce((t, b) => t + b.balls, 0)).toBe(inn.legalBalls)
        expect(inn.partnerships.reduce((t, p) => t + p.runs, 0)).toBe(inn.runs - penalty)
        expect(inn.fallOfWickets.length).toBe(inn.wickets)
        expect(inn.wickets).toBeLessThanOrEqual(inn.maxWickets)
      }
    }
  })
})

describe('other rules', () => {
  it('default overs per bowler', () => {
    expect([1, 2, 5, 8, 10, 12, 15, 20, 25].map(defaultMaxOvers)).toEqual([1, 1, 2, 2, 2, 3, 4, 4, 5])
  })
  it('limits dismissals by delivery', () => {
    const r = DEFAULT_RULES
    expect(allowedDismissals('noball', false, r).sort()).toEqual(['hit_twice', 'obstructing', 'run_out'])
    expect(allowedDismissals('none', true, r).sort()).toEqual(['hit_twice', 'obstructing', 'run_out'])
    expect(allowedDismissals('wide', false, r).sort()).toEqual(['hit_wicket', 'obstructing', 'run_out', 'stumped'])
    expect(allowedDismissals('none', false, r)).not.toContain('lbw')
    expect(canApply(setup(), [start(), nb()], ball(0, { wicket: { kind: 'bowled', out: 'A' } }))).toMatch(/not allowed/)
  })
  it('blocks consecutive overs and the over limit', () => {
    const s = setup({ maxOversPerBowler: 1 })
    const one = run([start(), ...dots(6)], s)
    expect(bowlerBlockedReason(one.state, one.inn, 'b1')).toBe('Bowled last over')
    const two = run([start(), ...dots(6), ev({ type: 'bowler', player: 'b2' }), ...dots(6)], s)
    expect(bowlerBlockedReason(two.state, two.inn, 'b1')).toBe('1/1 overs done')
    expect(two.bowl('b1').maidens).toBe(1)
  })
  it('byes keep a maiden; a shared over is nobody\'s maiden', () => {
    expect(run([start(), ball(4, { extra: 'bye' }), ...dots(5)]).bowl('b1').maidens).toBe(1)
    const shared = run([start(), ...dots(3), ev({ type: 'bowler', player: 'b2', midOver: true }), ...dots(3)])
    expect(shared.bowl('b1')).toMatchObject({ balls: 3, maidens: 0, oversUsed: 1 })
    expect(shared.bowl('b2')).toMatchObject({ balls: 3, maidens: 0 })
    expect(bowlerBlockedReason(shared.state, shared.inn, 'b1')).toBe('Bowled last over')
  })
  it('hat-trick across overs', () => {
    const w = (out: string) => ball(0, { wicket: { kind: 'bowled', out } })
    const bat = (player: string) => ev({ type: 'batter', player })
    const events = [start(), ...dots(4), w('A'), bat('a1'), w('a1'), bat('a2'), ev({ type: 'bowler', player: 'b2' }), ...dots(6), ev({ type: 'bowler', player: 'b1' })]
    const mid = run(events)
    const r = run([...events, w(mid.inn.striker!)])
    expect(r.bowl('b1').hatTricks).toBe(1)
    expect(r.state.highlight?.kind).toBe('hat_trick')
  })
  it('last batter may bat alone and keeps strike', () => {
    const s = setup({ lastBatterAlone: true }, 2)
    const r = run([start(), ball(0, { wicket: { kind: 'bowled', out: 'A' } }), ball(1)], s)
    expect(r.inn).toMatchObject({ striker: 'B', nonStriker: null, runs: 1, closed: null })
    expect(run([start(), ball(0, { wicket: { kind: 'bowled', out: 'A' } }), ball(0, { wicket: { kind: 'bowled', out: 'B' } })], s).inn).toMatchObject({ closed: 'all_out', wickets: 2 })
  })
  it('retired hurt is not a wicket and may return', () => {
    const r = run([start(), ev({ type: 'retire', player: 'A', kind: 'hurt' }), ev({ type: 'batter', player: 'a1' }), ball(0, { wicket: { kind: 'bowled', out: 'a1' } }), ev({ type: 'batter', player: 'A' })])
    expect(r.inn).toMatchObject({ wickets: 1, striker: 'A' })
    expect(r.bat('A').status).toBe('batting')
  })
  it('ties can be settled by a Super Over that does not count for stats', () => {
    const s = setup({ overs: 1 })
    const events = [start(), ...dots(6), chase(), ...dots(6)]
    expect(run(events, s).state.phase).toBe('tie_decision')
    const so = [...events, ev({ type: 'tie_decision', choice: 'super_over' }),
      ev({ type: 'innings_start', batting: 1, striker: 'b1', nonStriker: 'b2', bowler: 'A' }), ball(6), ...dots(5),
      ev({ type: 'innings_start', batting: 0, striker: 'A', nonStriker: 'B', bowler: 'b1' }), ball(4), ball(4)]
    const r = run(so, s)
    expect(r.state.result).toMatchObject({ type: 'super_over', winner: 0 })
    expect(matchLines(r.state).find((l) => l.id === 'A')!.runs).toBe(0)
  })
  it('flags later events that no longer fit, and an insertion repairs them', () => {
    const events = [start(), ball(1), ...dots(5), ev({ type: 'bowler', player: 'b2' }), ...dots(3)]
    const edited = editEvent(events, events[1]!.id, { type: 'ball', extra: 'wide', runs: 0 }, 'w')
    const s = replay(setup(), edited)
    expect(s.issues[0]!.message).toMatch(/ball is missing/)
    const fixed = insertBefore(edited, s.issues[0]!.eventId, ball())
    expect(replay(setup(), fixed).issues).toEqual([])
  })
  it('an edit into a wicket asks for the missing batter', () => {
    const events = [start(), ball(0), ball(1)]
    const s = replay(setup(), editEvent(events, events[1]!.id, { type: 'ball', extra: 'none', runs: 0, wicket: { kind: 'bowled', out: 'A' } }, 'w'))
    expect(s.issues[0]).toMatchObject({ needs: 'batter', index: 2 })
  })
  it('a common player stops bowling when coming in to bat', () => {
    const s = setup({}, 3)
    s.teams[1].players.push('a1')
    const events = [ev({ type: 'innings_start', batting: 0, striker: 'A', nonStriker: 'B', bowler: 'a1' }), ball(0, { wicket: { kind: 'bowled', out: 'A' } }), ev({ type: 'batter', player: 'a1' })]
    const r = run(events, s)
    expect(r.state.phase).toBe('new_bowler')
    expect(bowlerBlockedReason(r.state, r.inn, 'a1')).toBe('Batting now')
  })
  it('ranks by total points with movement', () => {
    const s = setup({ overs: 2 })
    const ms = [1, 2, 3].map((seed) => ({ id: `${seed}`, date: seed, state: replay(s, simulateMatch(s, seed)) }))
    const rows = rankings(ms, 'overall')
    expect(rows.length).toBe(12)
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1]!.points).toBeGreaterThanOrEqual(rows[i]!.points)
    expect(rows.reduce((t, r) => t + (r.move ?? 0), 0)).toBe(0)
  })
})

describe('putting mistakes right', () => {
  const id = () => `new${n++}`
  it('gives one ball to the other batter and leaves the rest alone', () => {
    const events = [start(), ball(4), ball(1), ball(2), ball()]
    const r = run(changeStriker(setup(), events, 1, 'one', id))
    expect(r.bat('A')).toMatchObject({ runs: 1, balls: 1, fours: 0 })
    expect(r.bat('B')).toMatchObject({ runs: 6, balls: 3, fours: 1 })
    expect(r.inn.runs).toBe(7)
    // Doing it again puts everything back, without piling up extra steps.
    const back = changeStriker(setup(), changeStriker(setup(), events, 1, 'one', id), 2, 'one', id)
    expect(back.map((e) => e.type)).toEqual(events.map((e) => e.type))
  })

  it('gives a ball and everything after it to the other batter', () => {
    const r = run(changeStriker(setup(), [start(), ball(1), ball(4), ball(), ball(1), ball(6)], 2, 'rest', id))
    expect(r.bat('A')).toMatchObject({ runs: 6, balls: 4 })
    expect(r.bat('B')).toMatchObject({ runs: 6, balls: 1 })
  })

  it('moves a wicket with its ball, so that the right batter stays in', () => {
    const events = [start(), ball(6), ball(0, { wicket: { kind: 'bowled', out: 'A' } }), ev({ type: 'batter', player: 'a1' }), ball(2)]
    const r = run(changeStriker(setup(), events, 2, 'one', id))
    expect(r.bat('B')).toMatchObject({ runs: 0, balls: 1, status: 'out' })
    expect(r.bat('A')).toMatchObject({ runs: 6, balls: 1, status: 'batting' })
    expect(r.bat('a1').runs).toBe(2)
  })

  it('works on the last ball of an over and of an innings', () => {
    const over = [start(), ...dots(5), ball(4), ev({ type: 'bowler', player: 'b2' }), ball(1)]
    const r = run(changeStriker(setup(), over, 6, 'one', id))
    expect(r.bat('B')).toMatchObject({ runs: 5, balls: 2 })
    const done = [start(), ...dots(5), ball(4), chase(), ball(1)]
    const s = setup({ overs: 1, maxOversPerBowler: 1 })
    const state = replay(s, changeStriker(s, done, 6, 'one', id))
    expect(state.issues).toEqual([])
    expect(state.innings[0]!.batters.map((b) => b.runs)).toEqual([0, 4])
  })

  it('exchanges a batter sent in by mistake within that innings only', () => {
    const events = [start(), ball(0, { wicket: { kind: 'bowled', out: 'A' } }), ev({ type: 'batter', player: 'a1' }), ball(4), ball(0, { wicket: { kind: 'bowled', out: 'a1' } }), ev({ type: 'batter', player: 'a2' }), ball(1)]
    const r = run(exchangeBatters(events, 2, 'a1', 'a2', id))
    expect(r.bat('a2')).toMatchObject({ runs: 4, status: 'out' })
    expect(r.bat('a1')).toMatchObject({ runs: 1, status: 'batting' })
  })

  it('exchanges two bowlers of neighbouring overs, wickets included', () => {
    const events = [start(), ball(0, { wicket: { kind: 'caught', out: 'A', fielders: ['b2'] } }), ev({ type: 'batter', player: 'a1' }), ...dots(5), ev({ type: 'bowler', player: 'b2' }), ball(4), ...dots(5), ev({ type: 'bowler', player: 'b1' }), ball(1)]
    const r = run(exchangeBowlers(events, 0, 'b1', 'b2', id))
    expect(r.bowl('b2')).toMatchObject({ wickets: 1, runs: 1, balls: 7 })
    expect(r.bowl('b1')).toMatchObject({ wickets: 0, runs: 4, balls: 6 })
    expect(r.bat('A').dismissal).toMatchObject({ kind: 'caught', bowler: 'b2', fielders: ['b1'] })
  })

  it('gives one over to another bowler without breaking the next one', () => {
    const events = [start(), ...dots(6), ev({ type: 'bowler', player: 'b2' }), ...dots(6)]
    const r = run(changeBowler(events, 0, 'b2', id))
    expect(r.bowl('b2').balls).toBe(12)
  })

  it('counts a catch by the bowler as caught and bowled, one catch and one wicket', () => {
    const r = run([start(), ball(0, { wicket: { kind: 'caught', out: 'A', fielders: ['b1'] } })])
    expect(r.bat('A').dismissal).toMatchObject({ kind: 'caught_bowled', bowler: 'b1' })
    expect(matchLines(r.state).find((l) => l.id === 'b1')).toMatchObject({ wickets: 1, catches: 1 })
  })
})

describe('awards and commentary', () => {
  const one = setup({ overs: 1, maxOversPerBowler: 1 })
  // Alpha make 24 through A and lose: Beta reach 25 with small shares.
  const lost = [start(), ...[6, 6, 6, 6, 0, 0].map((r) => ball(r)), chase(), ball(6), ball(6), ball(1), ball(6), ball(6)]

  it('gives Player of the Match to the winning side, even when a loser scored more points or was chosen', () => {
    const s = replay(one, [...lost, ev({ type: 'potm', player: 'A' })])
    expect(s.result?.winner).toBe(1)
    const star = matchLines(s).find((l) => l.potm)!
    expect(star.sides).toContain(1)
    expect(matchLines(replay(one, [...lost, ev({ type: 'potm', player: 'b2' })])).find((l) => l.potm)!.id).toBe('b2')
  })

  it('takes the best batter and bowler from either side', () => {
    const lines = matchLines(replay(one, lost))
    expect(bestPlayers(lines).batter!.id).toBe('A')
    expect(bestPlayers(lines).bowler).toBeNull()
  })

  it('tells the match ball by ball', () => {
    const events = [start(), ball(1), ball(6), wide(), ball(0, { wicket: { kind: 'caught', out: 'B', fielders: ['b1'] } }), ev({ type: 'batter', player: 'a1' }), ball(4)]
    const [inn] = commentary(replay(setup(), events), events, (p) => p.toUpperCase())
    const lines = inn!.overs[0]!.lines.map((l) => [l.text, l.call, l.detail].filter(Boolean).join(' | '))
    expect(inn!.before[0]!.text).toBe('A and B open the batting. B1 has the ball.')
    expect(lines).toEqual(['B1 to A | 1 run', 'B1 to B | SIX', 'B1 to B | Wide', 'B1 to B | OUT! | Caught & Bowled', expect.stringMatching(/^B c & b B1, 6 \(2\)$/), 'A1 comes in to bat.', 'B1 to A1 | FOUR'])
  })
})

describe('figures corrected by hand', () => {
  const c = { ...emptyCareer('p'), innings: 2, runs: 30, wickets: 3, highest: { runs: 20, out: true }, best: { wickets: 2, runs: 5 } }
  it('reads as entered, and later matches add up', () => {
    const fix = makeFix(c, { ...c, runs: 25, wickets: 4, highest: { runs: 15, out: false } })
    expect(applyFix(c, fix)).toMatchObject({ innings: 2, runs: 25, wickets: 4, highest: { runs: 15, out: false }, best: { wickets: 2, runs: 5 } })
    expect(applyFix({ ...c, runs: 40, wickets: 3, highest: { runs: 22, out: true } }, fix)).toMatchObject({ runs: 35, wickets: 4, highest: { runs: 22, out: true } })
  })
  it('stores nothing when nothing differs, and never goes below zero', () => {
    expect(makeFix(c, c)).toBeNull()
    expect(applyFix(emptyCareer('p'), { add: { runs: -5 } }).runs).toBe(0)
  })
})
