import { type BallRecord, DISMISSAL_NAMES, dismissalText, type Innings, type MatchEvent, type MatchState, type PlayerId, SUBSTITUTE } from '../engine'

export interface Line {
  id: string
  /** Null for something between two balls, such as a new batter. */
  ball: Pick<BallRecord, 'over' | 'label' | 'tone'> | null
  text: string
  /** The part that matters most, for example "SIX". */
  call?: string
  detail?: string
}
export interface OverStory { number: number; bowlers: PlayerId[]; runs: number; wickets: number; complete: boolean; score: string; lines: Line[] }
export interface InningsStory { index: number; team: string; color: string; superOver: boolean; score: string; overs: OverStory[]; /** Steps before the first ball or after the last one */ before: Line[] }

type Name = (id: PlayerId) => string
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

function call(b: BallRecord, e: Extract<MatchEvent, { type: 'ball' }>, name: Name): { call: string; detail?: string } {
  const noBall = b.bouncerNoBall || e.extra === 'noball'
  const off = e.boundary && (e.runs === 4 || e.runs === 6) ? (e.runs === 6 ? 'SIX' : 'FOUR') : ''
  if (b.wicket) {
    const w = b.wicket
    const by = (w.fielders ?? []).map((f) => (f === SUBSTITUTE ? 'a substitute' : name(f))).join(' and ')
    const how = w.kind === 'caught' ? `Caught by ${by || 'a substitute'}` : w.kind === 'stumped' ? `Stumped by ${by || 'a substitute'}`
      : w.kind === 'run_out' ? `Run Out${by ? ` by ${by}` : ''}` : DISMISSAL_NAMES[w.kind]
    const extra = [noBall && 'no ball', e.extra === 'wide' && 'wide', e.runs > 0 && `${plural(e.runs, 'run')} completed`].filter(Boolean).join(', ')
    return { call: 'OUT!', detail: extra ? `${how} (${extra})` : how }
  }
  if (e.extra === 'wide') return { call: 'Wide', detail: e.runs ? `plus ${plural(e.runs, 'run')}` : undefined }
  if (noBall) return { call: 'No ball', detail: [b.bouncerNoBall && 'second high ball of the over', off || (e.runs ? `plus ${plural(e.runs, 'run')}${e.noBallRunsAs === 'bye' ? ' in byes' : ''}` : '')].filter(Boolean).join(', ') || undefined }
  if (e.extra === 'bye' || e.extra === 'legbye') return { call: plural(e.runs, e.extra === 'bye' ? 'bye' : 'leg bye') }
  return { call: off || (e.runs ? plural(e.runs, 'run') : 'no run'), detail: b.bouncer ? 'one bounce for the over' : undefined }
}

/** The whole match in words, oldest first, grouped by innings and over. */
export function commentary(s: MatchState, events: readonly MatchEvent[], name: Name): InningsStory[] {
  const bad = new Set(s.issues.map((i) => i.eventId))
  const out: InningsStory[] = []
  let inn: Innings | undefined
  let story: InningsStory | undefined
  let runs = new Map<PlayerId, number>()
  const records = new Map(s.innings.flatMap((i) => i.overs.flatMap((o) => o.balls.map((b) => [b.eventId, { b, o }] as const))))
  for (const e of events) {
    if (bad.has(e.id)) continue
    if (e.type === 'innings_start') {
      inn = s.innings[out.length]
      if (!inn) break
      const team = s.setup.teams[inn.batting]
      runs = new Map()
      story = { index: inn.index, team: team.name, color: team.color, superOver: inn.superOver, score: `${inn.runs}/${inn.wickets}`, overs: [], before: [
        { id: e.id, ball: null, text: `${name(e.striker)} and ${name(e.nonStriker)} open the batting. ${name(e.bowler)} has the ball.` },
      ] }
      out.push(story)
      continue
    }
    if (!story || !inn) continue
    const list = story.overs[story.overs.length - 1]?.lines ?? story.before
    const note = (text: string) => list.push({ id: e.id, ball: null, text })
    const card = (id: PlayerId) => inn!.batters.find((x) => x.id === id)
    if (e.type === 'ball') {
      const hit = records.get(e.id)
      if (!hit) continue
      const { b, o } = hit
      let over = story.overs[story.overs.length - 1]
      if (over?.number !== o.number) {
        over = { number: o.number, bowlers: o.bowlers, runs: o.runs, wickets: o.wickets, complete: o.complete, score: '', lines: [] }
        story.overs.push(over)
      }
      over.score = b.scoreAfter
      const was = runs.get(b.striker) ?? 0
      runs.set(b.striker, was + b.batRuns)
      const what = call(b, e, name)
      over.lines.push({ id: e.id, ball: b, text: `${name(b.bowler)} to ${name(b.striker)}`, ...what, detail: [b.freeHit && 'free hit', what.detail].filter(Boolean).join(', ') || undefined })
      const mark = [50, 100].find((n) => was < n && was + b.batRuns >= n)
      if (mark) over.lines.push({ id: `${e.id}-mark`, ball: null, text: `${mark} up for ${name(b.striker)}!` })
      if (b.wicket) {
        const c = card(b.wicket.out)
        if (c) over.lines.push({ id: `${e.id}-out`, ball: null, text: `${name(c.id)} ${dismissalText(c, name)}, ${c.runs} (${c.balls})` })
      }
    } else if (e.type === 'batter') note(`${name(e.player)} comes in to bat.`)
    else if (e.type === 'bowler' && e.midOver) note(`${name(e.player)} takes over the bowling.`)
    else if (e.type === 'retire') note(`${name(e.player)} retires ${e.kind === 'hurt' ? 'hurt' : 'out'}.`)
    else if (e.type === 'timed_out') note(`${name(e.player)} is timed out.`)
    else if (e.type === 'penalty') note(`${plural(e.runs, 'penalty run')} to ${story.team}.`)
    else if (e.type === 'end_innings') note('The innings was ended early.')
    else if (e.type === 'abandon') note('The match was abandoned.')
  }
  return out
}
