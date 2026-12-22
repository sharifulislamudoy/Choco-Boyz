import { TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  allowedDismissals, availableBatters, type BallInput, bowlingPlayers, currentInnings, type Dismissal, DISMISSAL_NAMES, editEvent,
  type EventBody, type Extra, insertBefore, type MatchEvent, type MatchState, removeEvent, replay, resolveDelivery, SUBSTITUTE,
} from '../engine'
import { Button, Confirm, cx, Sheet, Tabs, Toggle } from '../components/ui'
import { BallChip } from '../components/Scorecard'
import { uuid } from '../lib/db'
import { PickButton } from '../setup/Openers'
import type { People } from './Sheets'

type Editing = { index: number; insert?: boolean } | null
const stamp = (body: EventBody) => ({ ...body, id: uuid() }) as MatchEvent

/** Every step of the match. Any ball can be changed; whatever stops fitting is flagged, never dropped quietly. */
export function BallLog({ s, events, people, onChange, onClose }: { s: MatchState; events: MatchEvent[]; people: People; onChange: (e: MatchEvent[]) => void; onClose: () => void }) {
  const [editing, setEditing] = useState<Editing>(null)
  const [choose, setChoose] = useState<{ index: number; what: 'batter' | 'bowler'; replace?: boolean } | null>(null)
  const [remove, setRemove] = useState<string | null>(null)
  const issues = new Map(s.issues.map((i) => [i.index, i]))
  const records = useMemo(() => new Map(s.innings.flatMap((i) => i.overs.flatMap((o) => o.balls)).map((b) => [b.eventId, b])), [s])
  const describe = (e: MatchEvent): string => {
    switch (e.type) {
      case 'innings_start': return `Innings: ${s.setup.teams[e.batting].name} batting`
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
    <Sheet title="All balls" onClose={onClose} wide>
      {s.issues.length > 0
        ? <p role="alert" className="cut mb-3 flex gap-2 border border-wicket bg-black p-3 font-semibold"><TriangleAlert aria-hidden className="shrink-0 text-wicket" /><span>{s.issues.length} step{s.issues.length > 1 ? 's do' : ' does'} not fit any more and {s.issues.length > 1 ? 'are' : 'is'} not being counted. Start with the first one: fixing it often fixes the rest.</span></p>
        : <p className="mb-3 text-dim">Tap a ball to change it. Everything after it is worked out again.</p>}
      <ol className="space-y-1.5">
        {events.map((e, index) => {
          const issue = issues.get(index)
          const r = records.get(e.id)
          const first = s.issues[0]?.index === index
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
        onDelete={editing.insert ? undefined : () => { setRemove(events[editing.index]!.id); setEditing(null) }}
        onSave={(body) => {
          const at = events[editing.index]!
          onChange(editing.insert ? insertBefore(events, at.id, stamp(body)) : editEvent(events, at.id, body, uuid()))
          setEditing(null)
        }} />}
      {choose && (() => {
        const before = replay(s.setup, events.slice(0, choose.index))
        const inn = currentInnings(before)
        const crease = [inn?.striker, inn?.nonStriker]
        const list = !inn ? [] : choose.what === 'batter' ? availableBatters(before, inn) : bowlingPlayers(before, inn).filter((p) => !crease.includes(p))
        return <Sheet title={choose.what === 'batter' ? 'Which batter?' : 'Which bowler?'} onClose={() => setChoose(null)}>
          <div className="grid grid-cols-2 gap-2">{list.map((p) => <PickButton key={p} id={p} people={people} onClick={() => {
            const at = events[choose.index]!
            const body: EventBody = choose.what === 'batter' ? { type: 'batter', player: p } : { type: 'bowler', player: p, override: true, ...(at.type === 'bowler' && at.midOver ? { midOver: true } : {}) }
            onChange(choose.replace ? editEvent(events, at.id, body, uuid()) : insertBefore(events, at.id, stamp(body)))
            setChoose(null)
          }} />)}</div>
        </Sheet>
      })()}
      {remove && <Confirm title="Remove this step?" text="Everything after it will be worked out again." action="Remove" onClose={() => setRemove(null)} onConfirm={() => onChange(removeEvent(events, remove))} />}
    </Sheet>
  )
}

const EXTRAS: [Extra, string][] = [['none', 'Normal'], ['wide', 'Wide'], ['noball', 'No ball'], ['bye', 'Bye'], ['legbye', 'Leg bye']]

function BallEditor({ s, ball, people, effect, onSave, onDelete, onClose }: {
  s: MatchState; ball: BallInput | null; people: People; effect: (b: EventBody) => number; onSave: (b: EventBody) => void; onDelete?: () => void; onClose: () => void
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
        <div className="grid grid-cols-3 gap-2">{EXTRAS.map(([v, t]) => <button key={v} type="button" aria-pressed={b.extra === v} className={chip(b.extra === v)} onClick={() => patch({ extra: v })}>{t}</button>)}</div>
        {b.extra === 'noball' && <Tabs label="Runs came from" value={b.noBallRunsAs === 'bat' || !b.noBallRunsAs ? 'bat' : 'bye'} onChange={(v) => patch({ noBallRunsAs: v })} options={[['bat', 'Off the bat'], ['bye', 'Byes']]} />}
        {(!wk || runOut) && <fieldset><legend className="mb-2 font-bold">{runOut ? 'Completed runs' : b.extra === 'wide' || b.extra === 'noball' ? 'Runs on top' : 'Runs'}</legend>
          <div className="grid grid-cols-4 gap-2">{(runOut ? [0, 1, 2, 3] : [0, 1, 2, 3, 4, 5, 6, 7]).map((n) => <button key={n} type="button" aria-pressed={b.runs === n} className={chip(b.runs === n)} onClick={() => patch({ runs: n, boundary: n === 4 || n === 6 })}>{n}</button>)}</div></fieldset>}
        {b.runs === 4 && !wk && <Toggle label="Reached the boundary" checked={!!b.boundary} onChange={(boundary) => patch({ boundary })} />}
        {b.extra !== 'wide' && <Toggle label="1 bounce (too high)" checked={!!b.bouncer} onChange={(bouncer) => patch({ bouncer })} />}
        <label className="block"><span className="mb-1 block font-bold">Wicket</span>
          <select className="field" value={wk?.kind ?? ''} onChange={(e) => {
            const kind = e.target.value as Dismissal | ''
            patch(kind ? { runs: 0, boundary: false, wicket: { kind, out: inn.striker ?? crease[0]!, fielders: kind === 'caught' || kind === 'stumped' || kind === 'run_out' ? [field[0] ?? SUBSTITUTE] : [] } } : { wicket: undefined })
          }}>
            <option value="">No wicket</option>
            {(wk && bad ? [wk.kind, ...kinds] : kinds).map((k) => <option key={k} value={k}>{DISMISSAL_NAMES[k]}</option>)}
          </select></label>
        {wk && (runOut || wk.kind === 'obstructing') && <label className="block"><span className="mb-1 block font-bold">Who is out</span>
          <select className="field" value={wk.out} onChange={(e) => patch({ wicket: { ...wk, out: e.target.value } })}>{crease.map((p) => <option key={p} value={p}>{people.name(p)}</option>)}</select></label>}
        {wk && ['caught', 'stumped', 'run_out'].includes(wk.kind) && <label className="block"><span className="mb-1 block font-bold">Fielder</span>
          <select className="field" value={wk.fielders?.[0] ?? ''} onChange={(e) => patch({ wicket: { ...wk, fielders: [e.target.value] } })}>{[...field, SUBSTITUTE].map((p) => <option key={p} value={p}>{people.name(p)}</option>)}</select></label>}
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
