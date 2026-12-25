import { useMemo, useState } from 'react'
import type { MatchEvent, MatchState } from '../engine'
import { commentary, type InningsStory, type Line, type OverStory } from '../lib/commentary'
import type { usePlayers } from '../lib/data'
import { BallChip, Scorecard } from './Scorecard'
import { cx, Tabs } from './ui'

type People = ReturnType<typeof usePlayers>

/** Scorecard and timeline of one match, for scorers and visitors, live and afterwards. */
export function MatchDetails({ s, events, people, live = false }: { s: MatchState; events: MatchEvent[]; people: People; live?: boolean }) {
  const [tab, setTab] = useState<'card' | 'line'>('card')
  return (
    <div className="space-y-4">
      <Tabs label="Show" value={tab} onChange={setTab} options={[['card', 'Scorecard'], ['line', 'Timeline']]} />
      {tab === 'card' ? <Scorecard s={s} people={people} /> : <Timeline s={s} events={events} people={people} live={live} />}
    </div>
  )
}

const CALL: Partial<Record<NonNullable<Line['ball']>['tone'], string>> = { four: 'text-four', six: 'text-six', wicket: 'text-wicket', extra: 'text-amber' }

function Row({ l }: { l: Line }) {
  if (!l.ball) return <li className="py-1.5 pl-[5.75rem] pr-3 text-sm text-dim">{l.text}</li>
  return (
    <li className="flex items-start gap-2.5 px-3 py-2">
      <span className="num w-8 shrink-0 pt-1 text-right text-sm text-dim">{l.ball.over}</span>
      <span className="grid w-10 shrink-0 justify-items-center"><BallChip label={l.ball.label} tone={l.ball.tone} small /></span>
      <p className="min-w-0 flex-1 pt-0.5 [overflow-wrap:anywhere]">{l.text}, <b className={CALL[l.ball.tone]}>{l.call}</b>{l.detail && <span className="text-dim"> {l.call?.endsWith('!') ? l.detail : `(${l.detail})`}</span>}</p>
    </li>
  )
}

function Over({ o, people, flip }: { o: OverStory; people: People; flip: boolean }) {
  const lines = flip ? [...o.lines].reverse() : o.lines
  return (
    <section aria-label={`Over ${o.number}`}>
      <header className="flex items-center justify-between gap-3 border-y border-gold-lo bg-raise px-3 py-2">
        <div className="min-w-0"><h4 className="title text-xl text-gold">Over {o.number}</h4><p className="truncate text-xs text-dim">{o.bowlers.map(people.name).join(', ')}</p></div>
        <p className="num shrink-0 text-right"><b className="title text-2xl">{o.score}</b><span className="block text-xs text-dim">{o.runs} run{o.runs === 1 ? '' : 's'}{o.wickets > 0 && `, ${o.wickets} wicket${o.wickets > 1 ? 's' : ''}`}{!o.complete && ' so far'}</span></p>
      </header>
      <ol className="divide-y divide-line/50 py-1">{lines.map((l) => <Row key={l.id} l={l} />)}</ol>
    </section>
  )
}

function Timeline({ s, events, people, live }: { s: MatchState; events: MatchEvent[]; people: People; live: boolean }) {
  const [order, setOrder] = useState<'new' | 'old'>(live ? 'new' : 'old')
  const all = useMemo(() => commentary(s, events, people.name), [s, events, people.name])
  const flip = order === 'new'
  const list = flip ? [...all].reverse() : all
  const innings = (i: InningsStory) => {
    const overs = i.overs.map((o) => <Over key={o.number} o={o} people={people} flip={flip} />)
    const intro = <ol key="intro" className="py-1">{i.before.map((l) => <Row key={l.id} l={{ ...l, text: l.text }} />)}</ol>
    return (
      <section key={i.index} aria-label={`${i.team} timeline`} className="cut overflow-hidden border border-line bg-pit">
        <header className="flex items-baseline justify-between gap-3 border-b-4 px-3 py-3" style={{ borderColor: i.color }}><h3 className="title min-w-0 text-2xl [overflow-wrap:anywhere]">{i.team}{i.superOver && ' · Super Over'}</h3><p className="title num text-3xl text-gold">{i.score}</p></header>
        {flip ? [...overs.reverse(), intro] : [intro, ...overs]}
      </section>
    )
  }
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Order" className="flex justify-end gap-1 text-sm">
        {([['new', 'Latest first'], ['old', 'From the start']] as const).map(([v, t]) => <button key={v} type="button" aria-pressed={order === v} onClick={() => setOrder(v)} className={cx('min-h-12 px-3 font-bold', order === v ? 'text-gold underline underline-offset-8' : 'text-dim')}>{t}</button>)}
      </div>
      {list.map(innings)}
    </div>
  )
}
