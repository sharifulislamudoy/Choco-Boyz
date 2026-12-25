import { ArrowLeftRight, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  allowedDismissals, availableBatters, type BallInput, battingPlayers, bowlingPlayers, changeBowler, changeStriker, currentInnings, type Dismissal, DISMISSAL_NAMES, editEvent,
  type EventBody, exchangeBatters, exchangeBowlers, type Extra, insertBefore, type MatchEvent, type MatchState, type PlayerId, removeEvent, replay, resolveDelivery, SUBSTITUTE,
} from '../engine'
import { Button, Confirm, cx, Sheet, Tabs, Toggle } from '../components/ui'
import { BallChip } from '../components/Scorecard'
import { uuid } from '../lib/db'
import { PickButton } from '../setup/Openers'
import type { People } from './Sheets'

type Editing = { index: number; insert?: boolean } | null
type What = 'batter' | 'bowler' | 'striker' | 'nonStriker' | 'opener'
const ASK: Record<What, string> = { batter: 'Which batter?', bowler: 'Which bowler?', striker: 'Who faced the first ball?', nonStriker: 'Who was at the other end?', opener: 'Who opened the bowling?' }
const stamp = (body: EventBody) => ({ ...body, id: uuid() }) as MatchEvent

/** Every step of the match. Any ball can be changed; whatever stops fitting is flagged, never dropped quietly. */
export function BallLog({ s, events, people, onChange, onClose }: { s: MatchState; events: MatchEvent[]; people: People; onChange: (e: MatchEvent[]) => void; onClose: () => void }) {
  const [editing, setEditing] = useState<Editing>(null)
  const [choose, setChoose] = useState<{ index: number; what: What; replace?: boolean } | null>(null)
  const [wrong, setWrong] = useState<number | null>(null)
  const [swap, setSwap] = useState(false)
  const [remove, setRemove] = useState<string | null>(null)
  const issues = new Map(s.issues.map((i) => [i.index, i]))
  const records = useMemo(() => new Map(s.innings.flatMap((i) => i.overs.flatMap((o) => o.balls)).map((b) => [b.eventId, b])), [s])
  const describe = (e: MatchEvent): string => {
    switch (e.type) {
      case 'innings_start': return `${s.setup.teams[e.batting].name} batting`
      case 'batter': return `${people.name(e.player)} comes in`
      case 'bowler': return `${people.name(e.player)} to bowl${e.midOver ? ' (mid-over)' : ''}`
      case 'retire': return `${people.name(e.player)} retired ${e.kind}`
      case 'timed_out': return `${people.name(e.player)} timed out`
      case 'swap': return 'Strike swapped'
      case 'penalty': return `${e.runs} penalty runs`
      case 'end_innings': return 'Innings ended by scorer'
      case 'tie_decision': return e.choice === 'tie' ? 'Left as a tie' : 'Super Over'
      case 'abandon': return 'Match abandoned'
      case 'potm': return `Player of the Match: ${people.name(e.player)}`
      case 'ball': return 'Ball'
    }
  }
  const small = 'cut-sm min-h-12 border border-line px-3 text-sm font-bold'
  return (
    <Sheet title="Fix a mistake" onClose={onClose} wide>
      {s.issues.length > 0
        ? <p role="alert" className="cut mb-3 flex gap-2 border border-wicket bg-black p-3 font-semibold"><TriangleAlert aria-hidden className="shrink-0 text-wicket" /><span>{s.issues.length} step{s.issues.length > 1 ? 's do' : ' does'} not fit any more and {s.issues.length > 1 ? 'are' : 'is'} not being counted. Start with the first one: fixing it often fixes the rest.</span></p>
        : <ul className="mb-4 space-y-1 text-sm text-dim">
            <li><b className="text-cream">Two names mixed up?</b> Swap their whole batting or bowling here.</li>
            <li><b className="text-cream">One ball went to the wrong batter?</b> Tap the ball, then “Wrong batter”.</li>
            <li><b className="text-cream">One over has the wrong bowler?</b> Press Change next to the name.</li>
            <li><b className="text-cream">Wrong runs or wicket?</b> Tap the ball and correct it.</li>
          </ul>}
      {s.innings.length > 0 && <Button tone="dark" className="mb-4 w-full" onClick={() => setSwap(true)}><ArrowLeftRight aria-hidden size={18} />Swap two players</Button>}
      <ol className="space-y-1.5">
        {events.map((e, index) => {
          const issue = issues.get(index)
          const r = records.get(e.id)
          const first = s.issues[0]?.index === index
          if (e.type === 'innings_start' && !issue)
            return <li key={e.id} className="cut mt-3 border border-gold-lo bg-pit px-3 pb-1 pt-2.5 first:mt-0"><p className="title text-xl text-gold">{describe(e)}</p>
              {([['striker', 'First to face', e.striker], ['nonStriker', 'Other end', e.nonStriker], ['opener', 'First bowler', e.bowler]] as const).map(([what, label, p]) => <p key={what} className="flex min-h-12 items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate"><span className="text-dim">{label}:</span> <b>{people.name(p)}</b></span>
                <button type="button" aria-label={`Change ${people.name(p)}, ${label.toLowerCase()}`} className="min-h-12 px-3 font-bold text-gold" onClick={() => setChoose({ index, what, replace: true })}>Change</button></p>)}</li>
          if (e.type !== 'ball' && !issue)
            return <li key={e.id} className="flex min-h-9 items-center justify-between gap-2 border-l-2 border-gold-lo pl-3 text-sm text-dim"><span>{describe(e)}</span>
              {(e.type === 'batter' || e.type === 'bowler') && <button type="button" className="min-h-12 px-3 font-bold text-gold" onClick={() => setChoose({ index, what: e.type as 'batter' | 'bowler', replace: true })}>Change</button>}</li>
          return (
            <li key={e.id} className={cx('cut border bg-black', issue ? 'border-wicket' : 'border-line')}>
              <button type="button" disabled={e.type !== 'ball'} onClick={() => setEditing({ index })} className="flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left disabled:cursor-default">
                {r ? <><span className="num w-10 text-sm text-dim">{r.over}</span><BallChip label={r.label} tone={r.tone} small /><span className="min-w-0 flex-1 truncate text-sm"><b>{people.name(r.striker)}</b> <span className="text-dim">from {people.name(r.bowler)}</span></span><span className="num text-sm font-bold text-gold">{r.scoreAfter}</span></>
                  : <span className="font-semibold">{e.type === 'ball' ? `Ball: ${e.runs} run${e.runs === 1 ? '' : 's'}${e.extra === 'none' ? '' : ` (${e.extra})`}` : describe(e)}</span>}
              </button>
              {issue && <div className="px-3 pb-3"><p className="mb-2 text-sm font-semibold text-wicket">{issue.message}</p>
                {first && <div className="flex flex-wrap gap-2">
                  {issue.needs && <button type="button" className={cx(small, 'border-gold text-gold')} onClick={() => setChoose({ index, what: issue.needs! })}>Add the {issue.needs}</button>}
                  {!issue.needs && <button type="button" className={cx(small, 'border-gold text-gold')} onClick={() => setEditing({ index, insert: true })}>Add a missing ball</button>}
                  <button type="button" className={small} onClick={() => setRemove(e.id)}>Remove this step</button>
                </div>}</div>}
            </li>
          )
        })}
      </ol>
      {editing && <BallEditor s={replay(s.setup, events.slice(0, editing.index))} ball={editing.insert ? null : (events[editing.index] as BallInput)} people={people} onClose={() => setEditing(null)}
        effect={(body) => {
          const at = events[editing.index]!
          const next = editing.insert ? insertBefore(events, at.id, stamp(body)) : editEvent(events, at.id, body, 'preview')
          return replay(s.setup, next).issues.length
        }}
        onWrongBatter={editing.insert || events[editing.index]!.type !== 'ball' ? undefined : () => { setWrong(editing.index); setEditing(null) }}
        onDelete={editing.insert ? undefined : () => { setRemove(events[editing.index]!.id); setEditing(null) }}
        onSave={(body) => {
          const at = events[editing.index]!
          onChange(editing.insert ? insertBefore(events, at.id, stamp(body)) : editEvent(events, at.id, body, uuid()))
          setEditing(null)
        }} />}
      {wrong !== null && <WrongBatter s={s} events={events} index={wrong} people={people} onClose={() => setWrong(null)} onSave={(next) => { onChange(next); setWrong(null) }} />}
      {swap && <SwapPlayers s={s} events={events} people={people} onClose={() => setSwap(false)} onSave={(next) => { onChange(next); setSwap(false) }} />}
      {choose && (() => {
        const { index, what, replace } = choose
        const at = events[index]!
        const before = replay(s.setup, events.slice(0, index))
        // For the opening three, the innings as it stands right after its first step.
        const inn = currentInnings(at.type === 'innings_start' ? replay(s.setup, events.slice(0, index + 1)) : before)
        const now: PlayerId | null = at.type === 'innings_start' ? (what === 'striker' ? at.striker : what === 'nonStriker' ? at.nonStriker : at.bowler) : at.type === 'batter' || at.type === 'bowler' ? at.player : null
        const crease = [inn?.striker, inn?.nonStriker]
        const batting = what === 'batter' || what === 'striker' || what === 'nonStriker'
        const list = (!inn ? [] : what === 'batter' ? availableBatters(before, inn) : batting ? battingPlayers(before, inn).filter((p) => p !== (at.type === 'innings_start' ? at.bowler : null)) : bowlingPlayers(before, inn).filter((p) => !crease.includes(p))).filter((p) => p !== now)
        return <Sheet title={ASK[what]} onClose={() => setChoose(null)}>
          {batting && replace && now && <p className="mb-3 text-sm text-dim">Everything recorded for {people.name(now)} from here on goes to the player you choose.</p>}
          <div className="grid grid-cols-2 gap-2">{list.map((p) => <PickButton key={p} id={p} people={people} onClick={() => {
            onChange(batting && replace && now ? exchangeBatters(events, index, now, p, uuid)
              : replace ? changeBowler(events, index, p, uuid)
              : insertBefore(events, at.id, stamp(what === 'batter' ? { type: 'batter', player: p } : { type: 'bowler', player: p, override: true })))
            setChoose(null)
          }} />)}</div>
        </Sheet>
      })()}
      {remove && <Confirm title="Remove this step?" text="Everything after it will be worked out again." action="Remove" onClose={() => setRemove(null)} onConfirm={() => onChange(removeEvent(events, remove))} />}
    </Sheet>
  )
}

/** For a scorer who mixed up two names: their whole batting or bowling in one innings trades places. */
function SwapPlayers({ s, events, people, onSave, onClose }: { s: MatchState; events: MatchEvent[]; people: People; onSave: (e: MatchEvent[]) => void; onClose: () => void }) {
  const [index, setIndex] = useState('0')
  const [what, setWhat] = useState<'bat' | 'bowl'>('bat')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const inn = s.innings[Number(index)]!
  const start = events.flatMap((e, i) => (e.type === 'innings_start' && !s.issues.some((x) => x.index === i) ? [i] : []))[inn.index]!
  const figures = (st: MatchState, p: PlayerId) => {
    const x = st.innings[inn.index]
    if (what === 'bat') { const c = x?.batters.find((q) => q.id === p); return c ? `${c.runs} (${c.balls})` : 'did not bat' }
    const c = x?.bowlers.find((q) => q.id === p)
    return c ? `${c.wickets}/${c.runs}` : 'did not bowl'
  }
  const all = s.setup.teams[what === 'bat' ? inn.batting : inn.batting === 0 ? 1 : 0].players
  const used = all.filter((p) => (what === 'bat' ? inn.batters : inn.bowlers).some((x) => x.id === p))
  const next = a && b ? (what === 'bat' ? exchangeBatters : exchangeBowlers)(events, start, a, b, uuid) : null
  const after = next && replay(s.setup, next)
  const broken = after ? after.issues.length - s.issues.length : 0
  const reset = () => { setA(''); setB('') }
  const pick = (label: string, value: string, set: (p: string) => void, list: PlayerId[]) => (
    <label className="block min-w-0"><span className="mb-1 block font-semibold">{label}</span>
      <select className="field" value={value} onChange={(e) => set(e.target.value)}><option value="">Choose</option>{list.map((p) => <option key={p} value={p}>{people.name(p)}: {figures(s, p)}</option>)}</select></label>
  )
  return (
    <Sheet title="Swap two players" onClose={onClose}>
      <div className="space-y-4">
        {s.innings.length > 1 && <Tabs label="Innings" value={index} onChange={(v) => { setIndex(v); reset() }} options={s.innings.map((x, i) => [String(i), `${s.setup.teams[x.batting].name} batting${x.superOver ? ' (SO)' : ''}`])} />}
        <Tabs label="What to swap" value={what} onChange={(v) => { setWhat(v); reset() }} options={[['bat', 'Batting'], ['bowl', 'Bowling and wickets']]} />
        {pick('First player', a, (p) => { setA(p); if (p === b) setB('') }, used)}
        {pick('Second player', b, setB, all.filter((p) => p !== a))}
        {after && <ul className="num cut space-y-1 border border-line bg-black p-4">{[a, b].map((p) => <li key={p} className="flex justify-between gap-3"><b className="min-w-0 truncate">{people.name(p)}</b><span className="shrink-0">{figures(s, p)} <span className="text-dim">→</span> <b className="text-bright">{figures(after, p)}</b></span></li>)}</ul>}
        {broken > 0 && <p className="text-sm font-semibold text-amber">{broken} later step{broken > 1 ? 's' : ''} will need fixing after this.</p>}
        <p className="text-sm text-dim">The team score and the result stay the same.</p>
        <Button className="w-full" disabled={!next} onClick={() => next && onSave(next)}>Swap</Button>
      </div>
    </Sheet>
  )
}

/** Moves a ball to the batter at the other end, and shows what that does to both scores before anything is saved. */
function WrongBatter({ s, events, index, people, onSave, onClose }: { s: MatchState; events: MatchEvent[]; index: number; people: People; onSave: (e: MatchEvent[]) => void; onClose: () => void }) {
  const inn = currentInnings(replay(s.setup, events.slice(0, index)))
  const [a, b] = [inn?.striker, inn?.nonStriker]
  if (!inn || !a || !b) return <Sheet title="Wrong batter" onClose={onClose}><p>There was only one batter in for this ball.</p></Sheet>
  const ball = events[index] as BallInput
  const score = (st: MatchState, p: PlayerId) => { const x = st.innings[inn.index]?.batters.find((q) => q.id === p); return x ? `${x.runs} (${x.balls})` : '0 (0)' }
  const option = (scope: 'one' | 'rest', title: string, text: string) => {
    const next = changeStriker(s.setup, events, index, scope, uuid)
    const after = replay(s.setup, next)
    const broken = after.issues.length - s.issues.length
    return (
      <div className="cut border border-line bg-black p-4">
        <h3 className="font-bold text-gold">{title}</h3><p className="mb-3 text-sm text-dim">{text}</p>
        <ul className="num mb-3 space-y-1">{[a, b].map((p) => <li key={p} className="flex justify-between gap-3"><b className="min-w-0 truncate">{people.name(p)}</b><span className="shrink-0">{score(s, p)} <span className="text-dim">→</span> <b className="text-bright">{score(after, p)}</b></span></li>)}</ul>
        {broken > 0 && <p className="mb-3 text-sm font-semibold text-amber">{broken} later step{broken > 1 ? 's' : ''} will need fixing after this.</p>}
        <Button className="w-full" aria-label={`${title}: change to ${people.name(b)}`} onClick={() => onSave(next)}>Give to {people.name(b)}</Button>
      </div>
    )
  }
  return (
    <Sheet title="Wrong batter" onClose={onClose}>
      <p className="mb-4">This ball is on <b>{people.name(a)}</b>. It should be <b>{people.name(b)}</b>.</p>
      <div className="space-y-3">
        {!ball.wicket && option('one', 'Only this ball', 'The balls after it stay as they are.')}
        {option('rest', ball.wicket ? 'This wicket and what follows' : 'This ball and all after it', `From here on, ${people.name(a)} and ${people.name(b)} trade places. Choose this if the strike was the wrong way round for a while. If it was put right later, tap that ball and do the same again.`)}
      </div>
    </Sheet>
  )
}

const EXTRAS: [Extra, string][] = [['none', 'Normal'], ['wide', 'Wide'], ['noball', 'No ball'], ['bye', 'Bye'], ['legbye', 'Leg bye']]

function BallEditor({ s, ball, people, effect, onSave, onDelete, onWrongBatter, onClose }: {
  s: MatchState; ball: BallInput | null; people: People; effect: (b: EventBody) => number; onSave: (b: EventBody) => void; onDelete?: () => void; onWrongBatter?: () => void; onClose: () => void
}) {
  const inn = currentInnings(s)
  const crease = [inn?.striker, inn?.nonStriker].filter((x): x is string => !!x)
  const [b, setB] = useState<BallInput>(ball ?? { extra: 'none', runs: 0, boundary: false })
  const patch = (p: Partial<BallInput>) => setB((x) => ({ ...x, ...p }))
  if (!inn) return null
  const { rules } = s.setup
  const eff = resolveDelivery(inn, b, rules).ball
  const kinds = allowedDismissals(eff.extra, inn.freeHit, rules)
  const wk = b.wicket
  const runOut = wk?.kind === 'run_out'
  const body: EventBody = { type: 'ball', extra: b.extra, runs: wk && !runOut ? 0 : b.runs, boundary: !wk && !!b.boundary }
  if (b.extra === 'noball') body.noBallRunsAs = b.noBallRunsAs ?? 'bat'
  if (b.bouncer && b.extra !== 'wide') body.bouncer = true
  if (wk) body.wicket = wk
  const bad = wk && !kinds.includes(wk.kind)
  const count = effect(body)
  const field = bowlingPlayers(s, inn).filter((p) => !crease.includes(p))
  const chip = (on: boolean) => cx('cut-sm min-h-12 border px-2 text-sm font-bold', on ? 'border-bright bg-bright text-black' : 'border-line bg-black')
  return (
    <Sheet title={ball ? 'Change ball' : 'Missing ball'} onClose={onClose}>
      <div className="space-y-4">
        {onWrongBatter && inn.striker && <div className="cut flex items-center justify-between gap-3 border border-line bg-black py-1 pl-3 pr-1"><span className="min-w-0 truncate"><span className="text-sm text-dim">Faced by</span> <b>{people.name(inn.striker)}</b></span>
          {inn.nonStriker && <Button tone="dark" className="shrink-0 px-3 text-sm" onClick={onWrongBatter}>Wrong batter</Button>}</div>}
        <div className="grid grid-cols-3 gap-2">{EXTRAS.map(([v, t]) => <button key={v} type="button" aria-pressed={b.extra === v} className={chip(b.extra === v)} onClick={() => patch({ extra: v })}>{t}</button>)}</div>
        {b.extra === 'noball' && <Tabs label="Runs came from" value={b.noBallRunsAs === 'bat' || !b.noBallRunsAs ? 'bat' : 'bye'} onChange={(v) => patch({ noBallRunsAs: v })} options={[['bat', 'Off the bat'], ['bye', 'Byes']]} />}
        {(!wk || runOut) && <fieldset><legend className="mb-2 font-bold">{runOut ? 'Completed runs' : b.extra === 'wide' || b.extra === 'noball' ? 'Runs on top' : 'Runs'}</legend>
          <div className="grid grid-cols-4 gap-2">{(runOut ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5, 6, 7]).map((n) => <button key={n} type="button" aria-pressed={b.runs === n} className={chip(b.runs === n)} onClick={() => patch({ runs: n, boundary: n === 4 || n === 6 })}>{n}</button>)}</div></fieldset>}
        {b.runs === 4 && !wk && <Toggle label="Reached the boundary" checked={!!b.boundary} onChange={(boundary) => patch({ boundary })} />}
        {b.extra !== 'wide' && <Toggle label="1 bounce (too high)" checked={!!b.bouncer} onChange={(bouncer) => patch({ bouncer })} />}
        <label className="block"><span className="mb-1 block font-bold">Wicket</span>
          <select className="field" value={wk?.kind ?? ''} onChange={(e) => {
            const kind = e.target.value as Dismissal | ''
            patch(kind ? { runs: 0, boundary: false, wicket: { kind, out: inn.striker ?? crease[0]!, fielders: kind === 'caught' || kind === 'stumped' || kind === 'run_out' ? [field.find((p) => p !== inn.bowler) ?? SUBSTITUTE] : [] } } : { wicket: undefined })
          }}>
            <option value="">No wicket</option>
            {(wk && bad ? [wk.kind, ...kinds] : kinds).map((k) => <option key={k} value={k}>{DISMISSAL_NAMES[k]}</option>)}
          </select></label>
        {wk && (runOut || wk.kind === 'obstructing') && <label className="block"><span className="mb-1 block font-bold">Who is out</span>
          <select className="field" value={wk.out} onChange={(e) => patch({ wicket: { ...wk, out: e.target.value } })}>{crease.map((p) => <option key={p} value={p}>{people.name(p)}</option>)}</select></label>}
        {wk && ['caught', 'stumped', 'run_out'].includes(wk.kind) && <label className="block"><span className="mb-1 block font-bold">Fielder</span>
          <select className="field" value={wk.fielders?.[0] ?? ''} onChange={(e) => patch({ wicket: { ...wk, fielders: [e.target.value] } })}>{[...field.filter((p) => wk.kind !== 'stumped' || p !== inn.bowler), SUBSTITUTE].map((p) => <option key={p} value={p}>{people.name(p)}{p === inn.bowler && wk.kind === 'caught' ? ' (bowler, caught & bowled)' : ''}</option>)}</select></label>}
        {runOut && <Tabs label="Who faces next" value={wk.nextToFace ?? 'new'} onChange={(nextToFace) => patch({ wicket: { ...wk, nextToFace } })} options={[['new', 'New batter faces'], ['survivor', 'Other batter faces']]} />}
        {bad && <p role="alert" className="font-semibold text-wicket">{DISMISSAL_NAMES[wk.kind]} is not allowed on this ball.</p>}
        {!bad && count > 0 && <p role="alert" className="font-semibold text-amber">After this change, {count} later step{count > 1 ? 's' : ''} will need fixing. You will be shown which.</p>}
        <div className={cx('grid gap-2', onDelete && 'grid-cols-[auto_1fr]')}>
          {onDelete && <Button tone="ghost" onClick={onDelete}>Delete</Button>}
          <Button disabled={!!bad} onClick={() => onSave(body)}>Save ball</Button>
        </div>
      </div>
    </Sheet>
  )
}
