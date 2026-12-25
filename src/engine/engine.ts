import {
  type Batter, type BallInput, type BallRecord, type Bowler, type Dismissal, type EventBody, type Extra,
  type Innings, type Issue, type MatchEvent, type MatchSetup, type MatchState, type PlayerId, type Rules,
  type Side, type WicketInput, SUBSTITUTE,
} from './types'

export const DEFAULT_RULES: Rules = {
  overs: 8, maxOversPerBowler: 2, ballsPerOver: 6, lbw: false, byes: true, legByes: false, freeHit: true,
  wideRuns: 1, noBallRuns: 1, bouncerLimit: 1, lastBatterAlone: false,
}

export function defaultMaxOvers(overs: number): number {
  if (overs <= 2) return 1
  if (overs <= 10) return 2
  if (overs <= 14) return 3
  if (overs <= 20) return 4
  return Math.ceil(overs / 5)
}

export const other = (side: Side): Side => (side === 0 ? 1 : 0)
export const formatOvers = (balls: number, perOver: number) => `${Math.floor(balls / perOver)}.${balls % perOver}`

const BOWLER_WICKETS: Dismissal[] = ['bowled', 'caught', 'caught_bowled', 'lbw', 'stumped', 'hit_wicket']
export const creditsBowler = (kind: Dismissal) => BOWLER_WICKETS.includes(kind)

/** Which dismissals the laws (and our house rules) allow for a delivery. */
export function allowedDismissals(extra: Extra, freeHit: boolean, rules: Rules): Dismissal[] {
  let list: Dismissal[] = [
    'bowled', 'caught', 'caught_bowled', 'run_out', 'stumped', 'hit_wicket', 'lbw', 'obstructing', 'hit_twice',
  ]
  const keep = (allowed: Dismissal[]) => { list = list.filter((d) => allowed.includes(d)) }
  if (!rules.lbw) list = list.filter((d) => d !== 'lbw')
  if (extra === 'noball' || freeHit) keep(['run_out', 'obstructing', 'hit_twice'])
  if (extra === 'wide') keep(['stumped', 'run_out', 'hit_wicket', 'obstructing'])
  if (extra === 'bye' || extra === 'legbye') keep(['run_out', 'obstructing'])
  return list
}

/** Applies the one-bounce rule: over the limit, a high ball becomes a no-ball. */
export function resolveDelivery(inn: Innings, ball: BallInput, rules: Rules): { ball: BallInput; bouncerNoBall: boolean } {
  if (!ball.bouncer || ball.extra === 'wide' || ball.extra === 'noball' || inn.bouncersThisOver < rules.bouncerLimit)
    return { ball, bouncerNoBall: false }
  const runsAs = ball.extra === 'bye' ? 'bye' : ball.extra === 'legbye' ? 'legbye' : 'bat'
  return { ball: { ...ball, extra: 'noball', noBallRunsAs: runsAs }, bouncerNoBall: true }
}

const crossed = (ball: BallInput) => !ball.boundary && ball.runs % 2 === 1
const isLegal = (ball: BallInput) => ball.extra !== 'wide' && ball.extra !== 'noball'

/**
 * Best guess for a run out: the batter was running towards the opposite end when it was broken, so the
 * new batter arrives there. Includes the end-of-over swap.
 */
export function guessNextToFace(inn: Innings, ball: BallInput, out: PlayerId, rules: Rules): 'new' | 'survivor' {
  let outAtStrikerEnd = out === inn.striker
  if (crossed(ball)) outAtStrikerEnd = !outAtStrikerEnd
  outAtStrikerEnd = !outAtStrikerEnd
  if (isLegal(ball) && (inn.legalBalls + 1) % rules.ballsPerOver === 0) outAtStrikerEnd = !outAtStrikerEnd
  return outAtStrikerEnd ? 'new' : 'survivor'
}

export const currentInnings = (s: MatchState): Innings | null => s.innings[s.innings.length - 1] ?? null
export const battingPlayers = (s: MatchState, inn: Innings) => s.setup.teams[inn.batting].players
export const bowlingPlayers = (s: MatchState, inn: Innings) => s.setup.teams[other(inn.batting)].players

/** Batters who can walk in now, including anyone who retired hurt earlier. */
export function availableBatters(s: MatchState, inn: Innings): PlayerId[] {
  return battingPlayers(s, inn).filter((p) => {
    if (p === inn.striker || p === inn.nonStriker) return false
    const b = inn.batters.find((x) => x.id === p)
    return !b || b.status === 'retired_hurt'
  })
}

export function maxOversFor(s: MatchState, inn: Innings) {
  return inn.superOver ? 1 : s.setup.rules.maxOversPerBowler
}

/** Null when the player may bowl, otherwise the reason shown in the picker. */
export function bowlerBlockedReason(s: MatchState, inn: Innings, player: PlayerId): string | null {
  if (player === inn.striker || player === inn.nonStriker) return 'Batting now'
  if (inn.previousBowlers.includes(player)) return 'Bowled last over'
  const max = maxOversFor(s, inn)
  const over = inn.overs[inn.overs.length - 1]
  const inThisOver = over && !over.complete && over.bowlers.includes(player)
  const used = inn.bowlers.find((b) => b.id === player)?.oversUsed ?? 0
  if (used >= max && !inThisOver) return `${used}/${max} overs done`
  return null
}

const midOver = (inn: Innings) => {
  const over = inn.overs[inn.overs.length - 1]
  return !!over && !over.complete
}

function batter(inn: Innings, id: PlayerId): Batter {
  let b = inn.batters.find((x) => x.id === id)
  if (!b) {
    b = { id, runs: 0, balls: 0, fours: 0, sixes: 0, status: 'batting' }
    inn.batters.push(b)
  }
  return b
}

function bowlerStats(inn: Innings, id: PlayerId): Bowler {
  let b = inn.bowlers.find((x) => x.id === id)
  if (!b) {
    b = { id, balls: 0, runs: 0, wickets: 0, maidens: 0, wides: 0, noBalls: 0, dots: 0, oversUsed: 0, hatTricks: 0 }
    inn.bowlers.push(b)
  }
  return b
}

export function createState(setup: MatchSetup): MatchState {
  return {
    setup, innings: [], phase: 'start_innings',
    next: { batting: setup.battingFirst, superOver: false, target: null },
    result: null, potm: null, issues: [], highlight: null, streaks: {},
  }
}

class Invalid extends Error {
  needs?: 'batter' | 'bowler'
  constructor(message: string, needs?: 'batter' | 'bowler') {
    super(message)
    this.needs = needs
  }
}
function must(ok: unknown, message: string, needs?: 'batter' | 'bowler'): asserts ok {
  if (!ok) throw new Invalid(message, needs)
}

function openPartnership(inn: Innings) {
  if (inn.striker || inn.nonStriker) {
    const a = inn.striker ?? inn.nonStriker!
    inn.partnerships.push({ a, b: inn.striker && inn.nonStriker ? inn.nonStriker : null, runs: 0, balls: 0 })
  }
}

function addPartnership(inn: Innings, runs: number, ball: boolean) {
  const p = inn.partnerships[inn.partnerships.length - 1]
  if (p) { p.runs += runs; if (ball) p.balls++ }
}

function closeInnings(s: MatchState, inn: Innings, why: NonNullable<Innings['closed']>) {
  inn.closed = why
  inn.freeHit = false
  for (const b of inn.batters) if (b.status === 'batting') b.status = 'not_out'
  if (inn.index % 2 === 0) {
    s.phase = 'start_innings'
    s.next = { batting: other(inn.batting), superOver: inn.superOver, target: inn.runs + 1 }
  } else settle(s, inn)
}

function settle(s: MatchState, chase: Innings) {
  const first = s.innings[chase.index - 1]!
  const name = (side: Side) => s.setup.teams[side].name
  s.next = null
  if (chase.runs === first.runs) { s.phase = 'tie_decision'; return }
  s.phase = 'finished'
  const winner = chase.runs > first.runs ? chase.batting : first.batting
  if (chase.superOver) {
    s.result = { type: 'super_over', winner, margin: 0, text: `${name(winner)} won the Super Over` }
  } else if (winner === chase.batting) {
    const n = chase.maxWickets - chase.wickets
    s.result = { type: 'wickets', winner, margin: n, text: `${name(winner)} won by ${n} wicket${n === 1 ? '' : 's'}` }
  } else {
    const n = first.runs - chase.runs
    s.result = { type: 'runs', winner, margin: n, text: `${name(winner)} won by ${n} run${n === 1 ? '' : 's'}` }
  }
}

/** Works out what the scorer has to do next after wickets, retirements and overs. */
function updatePhase(s: MatchState, inn: Innings) {
  if (inn.closed) return
  if (inn.target !== null && inn.runs >= inn.target) return closeInnings(s, inn, 'target')
  if (inn.wickets >= inn.maxWickets) return closeInnings(s, inn, 'all_out')
  if (inn.legalBalls >= inn.oversLimit * s.setup.rules.ballsPerOver) return closeInnings(s, inn, 'overs')
  if (!inn.striker || !inn.nonStriker) {
    if (availableBatters(s, inn).length > 0) { s.phase = 'new_batter'; return }
    const survivor = inn.striker ?? inn.nonStriker
    if (!survivor || !s.setup.rules.lastBatterAlone || inn.superOver) return closeInnings(s, inn, 'all_out')
    const last = inn.partnerships[inn.partnerships.length - 1]
    if (!inn.striker || last?.b || last?.a !== survivor) {
      inn.striker = survivor
      inn.nonStriker = null
      openPartnership(inn)
    }
  }
  s.phase = inn.bowler ? 'ball' : 'new_bowler'
}

function removeBatter(inn: Innings, player: PlayerId) {
  if (inn.striker === player) inn.striker = null
  else if (inn.nonStriker === player) inn.nonStriker = null
}

const swapEnds = (inn: Innings) => {
  // A batter alone always keeps the strike; a vacancy still changes ends.
  const t = inn.striker
  inn.striker = inn.nonStriker
  inn.nonStriker = t
}

function recordFall(s: MatchState, inn: Innings, player: PlayerId) {
  inn.wickets++
  inn.fallOfWickets.push({
    player, score: inn.runs, wicket: inn.wickets, over: formatOvers(inn.legalBalls, s.setup.rules.ballsPerOver),
  })
}

function ballLabel(ball: BallInput, bouncerNoBall: boolean): string {
  const r = ball.runs
  const base =
    ball.extra === 'wide' ? `Wd${r ? `+${r}` : ''}`
    : ball.extra === 'noball' ? `NB${r ? `+${r}` : ''}`
    : ball.extra === 'bye' ? `${r}b`
    : ball.extra === 'legbye' ? `${r}lb`
    : `${r}`
  if (ball.wicket) return base === '0' ? 'W' : `${base} W`
  return ball.bouncer && !bouncerNoBall && base === '0' ? '0↑' : base
}

function applyBall(s: MatchState, inn: Innings, input: BallInput, eventId: string) {
  const { rules } = s.setup
  const { ball, bouncerNoBall } = resolveDelivery(inn, input, rules)
  must(Number.isInteger(ball.runs) && ball.runs >= 0 && ball.runs <= 12, 'Runs are not valid')
  const strikerId = inn.striker!
  const bowlerId = inn.bowler!
  let wk = ball.wicket
  // Caught by the bowler is "caught & bowled", however it was entered and whoever turns out to have bowled it.
  if (wk?.kind === 'caught' && wk.fielders?.[0] === bowlerId) wk = { ...wk, kind: 'caught_bowled', fielders: [] }
  if (wk) {
    must(allowedDismissals(ball.extra, inn.freeHit, rules).includes(wk.kind),
      `${DISMISSAL_NAMES[wk.kind]} is not allowed on this ball`)
    must(wk.out === inn.striker || wk.out === inn.nonStriker, 'The batter given out is not at the crease')
    must(wk.kind === 'run_out' || wk.kind === 'obstructing' || wk.out === strikerId, 'Only the striker can be out this way')
    must(wk.kind === 'run_out' || ball.runs === 0, 'No runs count with this wicket')
    const crease = [inn.striker, inn.nonStriker]
    must(!wk.fielders?.some((f) => crease.includes(f)), 'A batter at the crease cannot be the fielder')
  }

  const legal = isLegal(ball)
  const wasFreeHit = inn.freeHit
  const striker = batter(inn, strikerId)
  const bowler = bowlerStats(inn, bowlerId)
  let over = inn.overs[inn.overs.length - 1]
  if (!over || over.complete) {
    over = { number: inn.overs.length + 1, bowlers: [], balls: [], runs: 0, charged: 0, wickets: 0, legal: 0, complete: false }
    inn.overs.push(over)
  }
  if (!over.bowlers.includes(bowlerId)) { over.bowlers.push(bowlerId); bowler.oversUsed++ }

  // Runs
  let batRuns = 0
  let team = ball.runs
  let charged = 0
  if (ball.extra === 'none') { batRuns = ball.runs; charged = ball.runs }
  else if (ball.extra === 'wide') {
    team += rules.wideRuns
    charged = team
    inn.extras.wides += team
    bowler.wides++
  } else if (ball.extra === 'noball') {
    team += rules.noBallRuns
    charged = rules.noBallRuns
    inn.extras.noBalls += rules.noBallRuns
    bowler.noBalls++
    if (ball.noBallRunsAs === 'bye') inn.extras.byes += ball.runs
    else if (ball.noBallRunsAs === 'legbye') inn.extras.legByes += ball.runs
    else { batRuns = ball.runs; charged += ball.runs }
  } else if (ball.extra === 'bye') inn.extras.byes += ball.runs
  else inn.extras.legByes += ball.runs

  const before = striker.runs
  inn.runs += team
  striker.runs += batRuns
  if (ball.extra !== 'wide') striker.balls++
  if (ball.boundary && batRuns === 4) striker.fours++
  if (ball.boundary && batRuns === 6) striker.sixes++
  bowler.runs += charged
  if (legal) { bowler.balls++; inn.legalBalls++; over.legal++; if (charged === 0) bowler.dots++ }
  over.runs += team
  over.charged += charged
  addPartnership(inn, team, ball.extra !== 'wide')

  if (ball.bouncer && ball.extra !== 'wide') inn.bouncersThisOver++
  inn.freeHit = rules.freeHit && (ball.extra === 'noball' || (wasFreeHit && ball.extra === 'wide'))

  // Strike
  const alone = !inn.nonStriker
  if (crossed(ball) && !alone) swapEnds(inn)

  // Wicket
  let hatTrick = false
  if (wk) {
    const credit = creditsBowler(wk.kind)
    const fielders = wk.kind === 'caught_bowled' ? [bowlerId] : (wk.fielders ?? [])
    const out = batter(inn, wk.out)
    out.status = 'out'
    out.dismissal = { kind: wk.kind, bowler: credit ? bowlerId : undefined, fielders }
    if (credit) bowler.wickets++
    over.wickets++
    recordFall(s, inn, wk.out)
    removeBatter(inn, wk.out)
    if (credit && !inn.superOver) {
      s.streaks[bowlerId] = (s.streaks[bowlerId] ?? 0) + 1
      if (s.streaks[bowlerId]! % 3 === 0) { bowler.hatTricks++; hatTrick = true }
    }
  }
  if (!inn.superOver && !(wk && creditsBowler(wk.kind))) s.streaks[bowlerId] = 0

  const label = ballLabel(ball, bouncerNoBall)
  const record: BallRecord = {
    eventId, label, over: `${over.number - 1}.${over.legal + (legal ? 0 : 1)}`,
    tone: wk ? 'wicket' : ball.extra === 'wide' || ball.extra === 'noball' ? 'extra'
      : ball.boundary && batRuns === 6 ? 'six' : ball.boundary && team >= 4 ? 'four' : team === 0 ? 'dot' : 'run',
    striker: strikerId, bowler: bowlerId, teamRuns: team, batRuns, legal, freeHit: wasFreeHit,
    bouncer: !!ball.bouncer, bouncerNoBall, wicket: wk, scoreAfter: `${inn.runs}/${inn.wickets}`,
  }
  over.balls.push(record)

  // End of over
  if (over.legal === rules.ballsPerOver) {
    over.complete = true
    if (over.bowlers.length === 1 && over.charged === 0) bowler.maidens++
    inn.previousBowlers = over.bowlers
    inn.bowler = null
    inn.bouncersThisOver = 0
    if (!alone) swapEnds(inn)
  }
  if (wk?.kind === 'run_out' && wk.nextToFace && !alone) {
    const survivor = inn.striker ?? inn.nonStriker
    inn.striker = wk.nextToFace === 'survivor' ? survivor : null
    inn.nonStriker = wk.nextToFace === 'survivor' ? null : survivor
  }

  const kind = hatTrick ? 'hat_trick' : wk ? 'wicket' : before < 50 && striker.runs >= 50 ? 'fifty'
    : ball.boundary && batRuns === 6 ? 'six' : ball.boundary && batRuns === 4 ? 'four' : null
  s.highlight = kind ? { kind, eventId } : null
  updatePhase(s, inn)
}

export const DISMISSAL_NAMES: Record<Dismissal, string> = {
  bowled: 'Bowled', caught: 'Caught', caught_bowled: 'Caught & Bowled', lbw: 'LBW', stumped: 'Stumped',
  hit_wicket: 'Hit Wicket', run_out: 'Run Out', obstructing: 'Obstructing field', hit_twice: 'Hit ball twice',
}

function apply(s: MatchState, ev: EventBody, eventId: string) {
  const { teams, rules } = s.setup
  if (ev.type === 'potm') {
    must(s.phase === 'finished', 'The match is not finished yet')
    must(teams.some((t) => t.players.includes(ev.player)), 'That player is not in this match')
    s.potm = ev.player
    return
  }
  must(s.phase !== 'finished', 'The match is already finished')

  if (ev.type === 'abandon') {
    s.phase = 'finished'
    s.next = null
    s.result = { type: 'no_result', winner: null, margin: 0, text: 'No result' }
    const inn = currentInnings(s)
    if (inn && !inn.closed) {
      inn.closed = 'ended'
      for (const b of inn.batters) if (b.status === 'batting') b.status = 'not_out'
    }
    return
  }
  if (ev.type === 'tie_decision') {
    must(s.phase === 'tie_decision', 'The match is not tied')
    if (ev.choice === 'tie') {
      s.phase = 'finished'
      s.result = { type: 'tie', winner: null, margin: 0, text: 'Match tied' }
    } else {
      s.phase = 'start_innings'
      // The side that batted second bats first in the Super Over.
      s.next = { batting: currentInnings(s)!.batting, superOver: true, target: null }
    }
    return
  }
  if (ev.type === 'innings_start') {
    must(s.phase === 'start_innings' && s.next, 'The current innings is still going')
    must(ev.batting === s.next.batting, 'The other team should be batting')
    const bat = teams[ev.batting].players
    must(ev.striker !== ev.nonStriker && bat.includes(ev.striker) && bat.includes(ev.nonStriker), 'Choose two batters from the batting team')
    must(teams[other(ev.batting)].players.includes(ev.bowler), 'Choose a bowler from the bowling team')
    must(ev.bowler !== ev.striker && ev.bowler !== ev.nonStriker, 'The bowler cannot be batting')
    const superOver = s.next.superOver
    const inn: Innings = {
      index: s.innings.length, batting: ev.batting, superOver, runs: 0, wickets: 0, legalBalls: 0,
      oversLimit: superOver ? 1 : rules.overs,
      maxWickets: superOver ? Math.min(2, bat.length - 1) : rules.lastBatterAlone ? bat.length : bat.length - 1,
      target: s.next.target, extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 },
      batters: [], bowlers: [], striker: ev.striker, nonStriker: ev.nonStriker, bowler: ev.bowler, previousBowlers: [],
      overs: [], fallOfWickets: [], partnerships: [], freeHit: false, bouncersThisOver: 0, closed: null,
    }
    batter(inn, ev.striker)
    batter(inn, ev.nonStriker)
    openPartnership(inn)
    s.innings.push(inn)
    s.next = null
    s.phase = 'ball'
    return
  }

  const inn = currentInnings(s)
  must(inn && !inn.closed, 'No innings is in progress')

  switch (ev.type) {
    case 'ball':
      must(s.phase !== 'new_batter', 'A new batter is needed before this ball', 'batter')
      must(s.phase !== 'new_bowler', 'The over was complete: a new bowler is needed before this ball', 'bowler')
      applyBall(s, inn, ev, eventId)
      break
    case 'batter': {
      must(s.phase === 'new_batter', 'No batter was needed here')
      must(availableBatters(s, inn).includes(ev.player), 'This batter is not available')
      const b = batter(inn, ev.player)
      b.status = 'batting'
      if (!inn.striker) inn.striker = ev.player
      else inn.nonStriker = ev.player
      // A common player cannot carry on bowling once they come in to bat.
      if (inn.bowler === ev.player) inn.bowler = null
      if (inn.striker && inn.nonStriker) openPartnership(inn)
      updatePhase(s, inn)
      break
    }
    case 'bowler': {
      const mid = midOver(inn)
      must(s.phase === 'new_bowler' || s.phase === 'ball', 'Choose the new batter first', 'batter')
      if (s.phase === 'ball') must(ev.midOver, 'The previous over is not complete: a ball is missing')
      must(teams[other(inn.batting)].players.includes(ev.player), 'This bowler is not in the bowling team')
      must(ev.player !== inn.striker && ev.player !== inn.nonStriker, 'The bowler cannot be batting')
      must(mid || inn.bowler === null || ev.midOver, 'The previous over is not complete')
      if (!ev.override) {
        const why = bowlerBlockedReason(s, inn, ev.player)
        must(!why, `This bowler cannot bowl: ${why}`)
      }
      inn.bowler = ev.player
      updatePhase(s, inn)
      break
    }
    case 'retire': {
      must(ev.player === inn.striker || ev.player === inn.nonStriker, 'That batter is not at the crease')
      const b = batter(inn, ev.player)
      if (ev.kind === 'hurt') b.status = 'retired_hurt'
      else {
        b.status = 'out'
        b.dismissal = { kind: 'retired_out', fielders: [] }
        recordFall(s, inn, ev.player)
      }
      removeBatter(inn, ev.player)
      // The batter who just retired hurt can only come back later, not straight away.
      if (ev.kind === 'hurt' && availableBatters(s, inn).every((p) => p === ev.player)) {
        const survivor = inn.striker ?? inn.nonStriker
        if (survivor && rules.lastBatterAlone && !inn.superOver) {
          inn.striker = survivor
          inn.nonStriker = null
          openPartnership(inn)
          s.phase = inn.bowler ? 'ball' : 'new_bowler'
        } else closeInnings(s, inn, 'all_out')
      } else updatePhase(s, inn)
      break
    }
    case 'timed_out': {
      must(s.phase === 'new_batter', 'No batter was due in')
      must(availableBatters(s, inn).includes(ev.player), 'This batter is not available')
      const b = batter(inn, ev.player)
      b.status = 'out'
      b.dismissal = { kind: 'timed_out', fielders: [] }
      recordFall(s, inn, ev.player)
      updatePhase(s, inn)
      break
    }
    case 'swap':
      must(inn.striker && inn.nonStriker, 'Two batters are needed to swap strike')
      swapEnds(inn)
      break
    case 'penalty':
      must(Number.isInteger(ev.runs) && ev.runs > 0 && ev.runs <= 20, 'Penalty runs are not valid')
      inn.runs += ev.runs
      inn.extras.penalty += ev.runs
      updatePhase(s, inn)
      break
    case 'end_innings':
      closeInnings(s, inn, 'ended')
      break
  }
}

/** Replays every event. Events that do not fit are reported as issues and left out, never guessed at. */
export function replay(setup: MatchSetup, events: readonly MatchEvent[]): MatchState {
  const s = createState(setup)
  events.forEach((ev, index) => {
    if (ev.type !== 'ball') s.highlight = null
    try {
      apply(s, ev, ev.id)
    } catch (e) {
      if (!(e instanceof Invalid)) throw e
      const issue: Issue = { eventId: ev.id, index, message: e.message }
      if (e.needs) issue.needs = e.needs
      s.issues.push(issue)
    }
  })
  return s
}

/** Returns an error message if the event cannot be added now, otherwise null. */
export function canApply(setup: MatchSetup, events: readonly MatchEvent[], ev: MatchEvent): string | null {
  const after = replay(setup, [...events, ev])
  return after.issues.find((i) => i.index === events.length)?.message ?? null
}

export const undo = (events: readonly MatchEvent[]): MatchEvent[] => events.slice(0, -1)

export function editEvent(events: readonly MatchEvent[], eventId: string, body: EventBody, newId: string): MatchEvent[] {
  return events.map((e) => (e.id === eventId ? ({ ...body, id: newId } as MatchEvent) : e))
}
export const removeEvent = (events: readonly MatchEvent[], eventId: string) => events.filter((e) => e.id !== eventId)
export function insertBefore(events: readonly MatchEvent[], eventId: string, ev: MatchEvent): MatchEvent[] {
  const i = events.findIndex((e) => e.id === eventId)
  return i < 0 ? [...events, ev] : [...events.slice(0, i), ev, ...events.slice(i)]
}

function inningsEnd(events: readonly MatchEvent[], from: number) {
  const end = events.findIndex((e, i) => i > from && e.type === 'innings_start')
  return end < 0 ? events.length : end
}

/**
 * Exchanges two batters from one step to the end of that innings: every ball they faced and every wicket they lost
 * changes hands. Changed steps get new IDs, so that other phones notice the change.
 */
export function exchangeBatters(events: readonly MatchEvent[], from: number, a: PlayerId, b: PlayerId, newId: () => string): MatchEvent[] {
  const end = inningsEnd(events, from)
  const flip = (p: PlayerId) => (p === a ? b : p === b ? a : p)
  return events.map((e, i) => {
    if (i < from || i >= end) return e
    if (e.type === 'innings_start') {
      const striker = flip(e.striker), nonStriker = flip(e.nonStriker)
      return striker === e.striker && nonStriker === e.nonStriker ? e : { ...e, striker, nonStriker, id: newId() }
    }
    if (e.type === 'batter' || e.type === 'retire' || e.type === 'timed_out') return flip(e.player) === e.player ? e : { ...e, player: flip(e.player), id: newId() }
    if (e.type === 'ball' && e.wicket && flip(e.wicket.out) !== e.wicket.out) return { ...e, wicket: { ...e.wicket, out: flip(e.wicket.out) }, id: newId() }
    return e
  })
}

/**
 * Exchanges two bowlers in the innings that starts at `from`: every over, run and wicket of one goes to the other.
 * A catch one of them took off the other's bowling turns round too, so that nobody ends up catching for himself.
 */
export function exchangeBowlers(events: readonly MatchEvent[], from: number, a: PlayerId, b: PlayerId, newId: () => string): MatchEvent[] {
  const end = inningsEnd(events, from)
  const flip = (p: PlayerId) => (p === a ? b : p === b ? a : p)
  let bowler: PlayerId | null = null
  return events.map((e, i) => {
    if (i < from || i >= end) return e
    if (e.type === 'innings_start' || e.type === 'bowler') bowler = e.type === 'bowler' ? e.player : e.bowler
    if (e.type === 'innings_start') return flip(e.bowler) === e.bowler ? e : { ...e, bowler: flip(e.bowler), id: newId() }
    if (e.type === 'bowler') return flip(e.player) === e.player ? e : { ...e, player: flip(e.player), override: true, id: newId() }
    if (e.type === 'ball' && bowler && flip(bowler) !== bowler && e.wicket?.fielders?.some((f) => flip(f) !== f)) return { ...e, wicket: { ...e.wicket, fielders: e.wicket.fielders.map(flip) }, id: newId() }
    return e
  })
}

/** Gives one over to another bowler. Later overs stay with whoever bowled them, even if a limit would now forbid it. */
export function changeBowler(events: readonly MatchEvent[], index: number, player: PlayerId, newId: () => string): MatchEvent[] {
  const end = inningsEnd(events, index)
  return events.map((e, i) => {
    if (i === index && e.type === 'innings_start') return { ...e, bowler: player, id: newId() }
    if (i < index || i >= end || e.type !== 'bowler') return e
    if (i === index) return { ...e, player, override: true, id: newId() }
    return e.override ? e : { ...e, override: true, id: newId() }
  })
}

/**
 * Gives a ball to the batter at the other end. `one` changes that ball alone; `rest` also changes everything after it,
 * for when the strike was wrong from there on. A ball that took a wicket always changes the rest, because the batter
 * who stays in is then the other one.
 */
export function changeStriker(setup: MatchSetup, events: readonly MatchEvent[], index: number, scope: 'one' | 'rest', newId: () => string): MatchEvent[] {
  const ball = events[index]
  const inn = currentInnings(replay(setup, events.slice(0, index)))
  if (ball?.type !== 'ball' || !inn?.striker || !inn.nonStriker) return [...events]
  const swap = (): MatchEvent => ({ type: 'swap', id: newId() })
  const whole = scope === 'rest' || !!ball.wicket
  const list = whole ? exchangeBatters(events, index, inn.striker, inn.nonStriker, newId) : [...events]
  if (!whole) {
    // Back to the original ends, unless this ball ended the innings.
    const after = currentInnings(replay(setup, events.slice(0, index + 1)))
    if (after && !after.closed) {
      if (list[index + 1]?.type === 'swap') list.splice(index + 1, 1)
      else list.splice(index + 1, 0, swap())
    }
  }
  if (list[index - 1]?.type === 'swap') list.splice(index - 1, 1)
  else list.splice(index, 0, swap())
  return list
}

export const totalExtras = (inn: Innings) =>
  inn.extras.wides + inn.extras.noBalls + inn.extras.byes + inn.extras.legByes + inn.extras.penalty

export const rate = (runs: number, balls: number, perOver: number) => (balls ? ((runs / balls) * perOver).toFixed(2) : '–')
export const strikeRate = (runs: number, balls: number) => (balls ? ((runs / balls) * 100).toFixed(1) : '–')

export function dismissalText(b: Batter, name: (id: PlayerId) => string): string {
  if (b.status === 'retired_hurt') return 'retired hurt'
  if (!b.dismissal) return 'not out'
  const { kind, fielders, bowler } = b.dismissal
  const f = fielders.map((x) => (x === SUBSTITUTE ? 'sub' : name(x))).join('/')
  const by = bowler ? `b ${name(bowler)}` : ''
  switch (kind) {
    case 'bowled': return by
    case 'caught': return `c ${f || 'sub'} ${by}`
    case 'caught_bowled': return `c & ${by}`
    case 'lbw': return `lbw ${by}`
    case 'stumped': return `st ${f || 'sub'} ${by}`
    case 'hit_wicket': return `hit wicket ${by}`
    case 'run_out': return f ? `run out (${f})` : 'run out'
    case 'obstructing': return 'obstructing the field'
    case 'hit_twice': return 'hit the ball twice'
    case 'retired_out': return 'retired out'
    case 'timed_out': return 'timed out'
  }
}

export type { WicketInput }
