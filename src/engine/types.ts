export type Side = 0 | 1
export type PlayerId = string

export interface Rules {
  overs: number
  maxOversPerBowler: number
  ballsPerOver: number
  lbw: boolean
  byes: boolean
  legByes: boolean
  freeHit: boolean
  wideRuns: number
  noBallRuns: number
  bouncerLimit: number
  lastBatterAlone: boolean
}

export interface TeamSetup {
  name: string
  color: string
  players: PlayerId[]
  captain?: PlayerId | null
}

export interface MatchSetup {
  teams: [TeamSetup, TeamSetup]
  rules: Rules
  toss: { winner: Side; decision: 'bat' | 'bowl' }
  battingFirst: Side
}

export type Extra = 'none' | 'wide' | 'noball' | 'bye' | 'legbye'

export type Dismissal =
  | 'bowled'
  | 'caught'
  | 'caught_bowled'
  | 'lbw'
  | 'stumped'
  | 'hit_wicket'
  | 'run_out'
  | 'obstructing'
  | 'hit_twice'

/** Used instead of a player ID when a substitute fielder is involved. No stats are credited. */
export const SUBSTITUTE = 'substitute'

export interface WicketInput {
  kind: Dismissal
  out: PlayerId
  fielders?: PlayerId[]
  /** Run outs only: who faces the next ball, already including any end-of-over swap. */
  nextToFace?: 'new' | 'survivor'
}

export interface BallInput {
  extra: Extra
  /** Runs apart from the automatic wide / no-ball penalty. */
  runs: number
  /** True when the ball reached the boundary, so nobody physically ran. */
  boundary?: boolean
  /** No-balls only: where the additional runs came from. */
  noBallRunsAs?: 'bat' | 'bye' | 'legbye'
  /** Umpire's "one bounce for the over" call. */
  bouncer?: boolean
  wicket?: WicketInput
}

export type EventBody =
  | {
      type: 'innings_start'
      batting: Side
      striker: PlayerId
      nonStriker: PlayerId
      bowler: PlayerId
      superOver?: boolean
    }
  | ({ type: 'ball' } & BallInput)
  | { type: 'batter'; player: PlayerId }
  | { type: 'bowler'; player: PlayerId; midOver?: boolean; override?: boolean }
  | { type: 'retire'; player: PlayerId; kind: 'hurt' | 'out' }
  | { type: 'timed_out'; player: PlayerId }
  | { type: 'swap' }
  | { type: 'penalty'; runs: number }
  | { type: 'end_innings' }
  | { type: 'tie_decision'; choice: 'tie' | 'super_over' }
  | { type: 'abandon' }
  | { type: 'potm'; player: PlayerId }

export type MatchEvent = EventBody & { id: string }

export interface Batter {
  id: PlayerId
  runs: number
  balls: number
  fours: number
  sixes: number
  status: 'batting' | 'out' | 'retired_hurt' | 'not_out'
  dismissal?: {
    kind: Dismissal | 'retired_out' | 'timed_out'
    bowler?: PlayerId
    fielders: PlayerId[]
  }
}

export interface Bowler {
  id: PlayerId
  balls: number
  runs: number
  wickets: number
  maidens: number
  wides: number
  noBalls: number
  dots: number
  /** Overs begun or shared; a part-over uses up one of the bowler's overs. */
  oversUsed: number
  hatTricks: number
}

export interface BallRecord {
  eventId: string
  over: string
  label: string
  tone: 'dot' | 'run' | 'four' | 'six' | 'wicket' | 'extra'
  striker: PlayerId
  bowler: PlayerId
  teamRuns: number
  batRuns: number
  legal: boolean
  freeHit: boolean
  bouncer: boolean
  /** A second high ball in the over, turned into a no-ball by the engine. */
  bouncerNoBall: boolean
  wicket?: WicketInput
  scoreAfter: string
}

export interface OverLog {
  number: number
  bowlers: PlayerId[]
  balls: BallRecord[]
  runs: number
  charged: number
  wickets: number
  legal: number
  complete: boolean
}

export interface Partnership {
  a: PlayerId
  b: PlayerId | null
  runs: number
  balls: number
}

export interface Innings {
  index: number
  batting: Side
  superOver: boolean
  runs: number
  wickets: number
  legalBalls: number
  oversLimit: number
  maxWickets: number
  target: number | null
  extras: { wides: number; noBalls: number; byes: number; legByes: number; penalty: number }
  batters: Batter[]
  bowlers: Bowler[]
  striker: PlayerId | null
  nonStriker: PlayerId | null
  bowler: PlayerId | null
  previousBowlers: PlayerId[]
  overs: OverLog[]
  fallOfWickets: { player: PlayerId; score: number; wicket: number; over: string }[]
  partnerships: Partnership[]
  freeHit: boolean
  bouncersThisOver: number
  closed: null | 'overs' | 'all_out' | 'target' | 'ended'
}

export type Phase =
  | 'start_innings'
  | 'new_batter'
  | 'new_bowler'
  | 'ball'
  | 'tie_decision'
  | 'finished'

export interface Issue {
  eventId: string
  index: number
  message: string
  needs?: 'batter' | 'bowler'
}

export interface MatchResult {
  type: 'runs' | 'wickets' | 'super_over' | 'tie' | 'no_result'
  winner: Side | null
  margin: number
  text: string
}

export type Highlight = 'four' | 'six' | 'wicket' | 'fifty' | 'hat_trick'

export interface MatchState {
  setup: MatchSetup
  innings: Innings[]
  phase: Phase
  /** For the next innings, when phase is start_innings. */
  next: { batting: Side; superOver: boolean; target: number | null } | null
  result: MatchResult | null
  potm: PlayerId | null
  issues: Issue[]
  highlight: { kind: Highlight; eventId: string } | null
  streaks: Record<PlayerId, number>
}
