import { z } from 'zod'

const id = z.uuid()
/** A player at the crease, or "substitute" for fielders. */
const pid = z.union([z.uuid(), z.literal('substitute')])
const side = z.union([z.literal(0), z.literal(1)])
const eid = { id }

export const eventSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...eid, type: z.literal('innings_start'), batting: side, striker: id, nonStriker: id, bowler: id, superOver: z.boolean().optional() }),
  z.strictObject({
    ...eid, type: z.literal('ball'), extra: z.enum(['none', 'wide', 'noball', 'bye', 'legbye']), runs: z.int().min(0).max(12),
    boundary: z.boolean().optional(), noBallRunsAs: z.enum(['bat', 'bye', 'legbye']).optional(), bouncer: z.boolean().optional(),
    wicket: z.strictObject({
      kind: z.enum(['bowled', 'caught', 'caught_bowled', 'lbw', 'stumped', 'hit_wicket', 'run_out', 'obstructing', 'hit_twice']),
      out: id, fielders: z.array(pid).max(3).optional(), nextToFace: z.enum(['new', 'survivor']).optional(),
    }).optional(),
  }),
  z.strictObject({ ...eid, type: z.literal('batter'), player: id }),
  z.strictObject({ ...eid, type: z.literal('bowler'), player: id, midOver: z.boolean().optional(), override: z.boolean().optional() }),
  z.strictObject({ ...eid, type: z.literal('retire'), player: id, kind: z.enum(['hurt', 'out']) }),
  z.strictObject({ ...eid, type: z.literal('timed_out'), player: id }),
  z.strictObject({ ...eid, type: z.literal('swap') }),
  z.strictObject({ ...eid, type: z.literal('penalty'), runs: z.int().min(1).max(20) }),
  z.strictObject({ ...eid, type: z.literal('end_innings') }),
  z.strictObject({ ...eid, type: z.literal('tie_decision'), choice: z.enum(['tie', 'super_over']) }),
  z.strictObject({ ...eid, type: z.literal('abandon') }),
  z.strictObject({ ...eid, type: z.literal('potm'), player: id }),
])

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const rules = z.strictObject({
  overs: z.int().min(1).max(50), maxOversPerBowler: z.int().min(1).max(50), ballsPerOver: z.int().min(1).max(10), lbw: z.boolean(), byes: z.boolean(),
  legByes: z.boolean(), freeHit: z.boolean(), wideRuns: z.int().min(0).max(10), noBallRuns: z.int().min(0).max(10), bouncerLimit: z.int().min(0).max(10), lastBatterAlone: z.boolean(),
})
const team = z.strictObject({ name: z.string().min(1).max(40), color, players: z.array(id).min(2).max(30), captain: id.nullish() })

export const matchSchema = z.strictObject({
  deviceId: z.string().min(8).max(64), createdAt: z.int().positive(), status: z.enum(['live', 'finished']),
  setup: z.strictObject({ teams: z.tuple([team, team]), rules, toss: z.strictObject({ winner: side, decision: z.enum(['bat', 'bowl']) }), battingFirst: side }),
  from: z.int().min(0).max(5000), previousId: id.nullable(), events: z.array(eventSchema).max(5000),
})
export const lockSchema = z.strictObject({ deviceId: z.string().min(8).max(64) })

/** Only our own photo host may be stored, so nobody can plant a link to somewhere else. */
const photo = z.string().max(500).regex(/^https:\/\/res\.cloudinary\.com\//)
/** The same list as COUNTS in src/engine/fix.ts; a test compares them. */
const FIGURES = [
  'matches', 'innings', 'notOuts', 'runs', 'balls', 'fours', 'sixes', 'thirties', 'fifties', 'hundreds', 'ducks',
  'ballsBowled', 'conceded', 'wickets', 'maidens', 'hatTricks', 'catches', 'stumpings', 'runOuts', 'potm',
] as const
const figure = z.int().min(0).max(999_999)
const high = z.strictObject({ runs: figure, out: z.boolean() })
const best = z.strictObject({ wickets: figure, runs: figure })
const statFix = z.strictObject({
  add: z.partialRecord(z.enum(FIGURES), z.int().min(-999_999).max(999_999)),
  highest: z.strictObject({ to: high, was: high.nullable() }).optional(), best: z.strictObject({ to: best, was: best.nullable() }).optional(),
})
export const playerSchema = z.strictObject({
  id, name: z.string().trim().min(1).max(40), nickname: z.string().max(20), photo: photo.nullable(), jersey: z.string().max(3),
  role: z.enum(['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper']), batting: z.enum(['Right', 'Left']), bowling: z.string().max(40), archived: z.boolean(), deleted: z.boolean(),
  // Left out by phones that still run an older version: what is stored then stays.
  stats: statFix.nullable().optional(),
})
export const teamNameSchema = z.strictObject({ id: z.string().min(1).max(40), name: z.string().min(1).max(40), color, usedAt: z.int() })
export const momentSchema = z.strictObject({
  id, photo, width: z.int().min(1).max(10000), height: z.int().min(1).max(10000), caption: z.string().max(140), matchId: id.nullable(), createdAt: z.int(), deleted: z.boolean(),
})
export const likesSchema = z.strictObject({ likes: z.array(z.strictObject({ id, momentId: id })).min(1).max(50) })
export const settingSchema = z.strictObject({ value: rules })
export const photoSchema = z.strictObject({ id: z.string().regex(/^[\w-]{1,80}$/), kind: z.enum(['players', 'moments']), data: z.string().max(2_800_000) })
/** The page that was opened first, as a plain path. */
export const visitSchema = z.object({ page: z.string().regex(/^\/[\w/-]{0,120}$/).catch('/') })
export const loginSchema = z.strictObject({ passcode: z.string().min(1).max(200) })
export { id as idSchema }
