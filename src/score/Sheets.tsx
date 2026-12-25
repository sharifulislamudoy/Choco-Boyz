import { useState } from 'react'
import {
  allowedDismissals, bowlingPlayers, currentInnings, DISMISSAL_NAMES, type BallInput, type Dismissal, type EventBody, guessNextToFace,
  type MatchState, type PlayerId, resolveDelivery, SUBSTITUTE,
} from '../engine'
import { Button, cx, Sheet, Tabs } from '../components/ui'
import type { usePlayers } from '../lib/data'
import { PickButton } from '../setup/Openers'

export type People = ReturnType<typeof usePlayers>
export type Send = (body: EventBody) => boolean
type Delivery = Pick<BallInput, 'extra' | 'bouncer' | 'noBallRunsAs'>
export type OpenSheet =
  | { kind: 'wide' | 'noball' | 'bye' | 'legbye' | 'bounce' | 'more_runs' | 'more' | 'log' | 'bowler' }
  | { kind: 'wicket'; delivery: Delivery }

const boundary = (runs: number) => runs === 4 || runs === 6
const key = 'cut title num min-h-16 border border-line bg-black text-2xl active:bg-raise'

function RunKeys({ values, label, onPick }: { values: number[]; label: (n: number) => string; onPick: (n: number) => void }) {
  return <div className="grid grid-cols-3 gap-2">{values.map((n) => <button key={n} type="button" className={cx(key, n === 4 && 'text-four', n === 6 && 'text-six')} onClick={() => onPick(n)}>{label(n)}</button>)}</div>
}

export function ExtraSheet({ kind, s, onClose, send, onWicket }: { kind: 'wide' | 'noball' | 'bye' | 'legbye' | 'bounce' | 'more_runs'; s: MatchState; onClose: () => void; send: Send; onWicket: (d: Delivery) => void }) {
  const [as, setAs] = useState<'bat' | 'bye'>('bat')
  const inn = currentInnings(s)!
  const ball = (b: BallInput) => { if (send({ type: 'ball', ...b })) onClose() }
  const wicket = (d: Delivery) => <Button tone="danger" className="mt-3 w-full" onClick={() => onWicket(d)}>With a wicket</Button>
  const penalty = kind === 'wide' ? s.setup.rules.wideRuns : s.setup.rules.noBallRuns

  if (kind === 'wide')
    return <Sheet title="Wide" onClose={onClose}>
      <p className="mb-3 text-dim">{penalty} for the wide, plus any runs taken.</p>
      <RunKeys values={[0, 1, 2, 3, 4, 6]} label={(n) => (n ? `Wd+${n}` : 'Wd')} onPick={(runs) => ball({ extra: 'wide', runs, boundary: boundary(runs) })} />
      {wicket({ extra: 'wide' })}
    </Sheet>
  if (kind === 'noball')
    return <Sheet title="No ball" onClose={onClose}>
      <Tabs label="Runs came from" value={as} onChange={setAs} options={[['bat', 'Off the bat'], ['bye', 'Byes']]} />
      <div className="mt-3"><RunKeys values={[0, 1, 2, 3, 4, 6]} label={(n) => (n ? `NB+${n}` : 'NB')} onPick={(runs) => ball({ extra: 'noball', runs, boundary: boundary(runs), noBallRunsAs: as })} /></div>
      {wicket({ extra: 'noball', noBallRunsAs: as })}
    </Sheet>
  if (kind === 'bye' || kind === 'legbye')
    return <Sheet title={kind === 'bye' ? 'Byes' : 'Leg byes'} onClose={onClose}>
      <RunKeys values={[1, 2, 3, 4]} label={String} onPick={(runs) => ball({ extra: kind, runs, boundary: boundary(runs) })} />
      {wicket({ extra: kind })}
    </Sheet>
  if (kind === 'more_runs')
    return <Sheet title="Other runs" onClose={onClose}>
      <div className="grid grid-cols-3 gap-2">
        {[4, 5, 7].map((n) => <button key={n} type="button" className={key} onClick={() => ball({ extra: 'none', runs: n, boundary: false })}>{n}{n === 4 && <span className="block font-sans text-xs font-semibold normal-case text-dim">all run</span>}</button>)}
      </div>
    </Sheet>
  const over = resolveDelivery(inn, { extra: 'none', runs: 0, bouncer: true }, s.setup.rules).bouncerNoBall
  return <Sheet title={over ? 'High again: no ball' : '1 bounce for the over'} onClose={onClose}>
    <p className={cx('mb-3', over ? 'font-semibold text-amber' : 'text-dim')}>{over ? `The limit for this over is used. This will be scored as a no-ball${s.setup.rules.freeHit ? ' and the next ball is a free hit' : ''}.` : 'A legal ball. How many runs?'}</p>
    <RunKeys values={[0, 1, 2, 3, 4, 6]} label={String} onPick={(runs) => ball({ extra: 'none', runs, boundary: boundary(runs), bouncer: true })} />
    {wicket({ extra: 'none', bouncer: true })}
  </Sheet>
}

export function WicketSheet({ s, people, delivery, onClose, send }: { s: MatchState; people: People; delivery: Delivery; onClose: () => void; send: Send }) {
  const inn = currentInnings(s)!
  const { rules } = s.setup
  const effective = resolveDelivery(inn, { runs: 0, ...delivery }, rules).ball
  const kinds = allowedDismissals(effective.extra, inn.freeHit, rules)
  const [kind, setKind] = useState<Dismissal | 'retired_out' | 'retired_hurt' | null>(null)
  const [out, setOut] = useState<PlayerId>(inn.striker!)
  const [runs, setRuns] = useState(0)
  const [fielders, setFielders] = useState<PlayerId[]>([])
  const [face, setFace] = useState<'new' | 'survivor' | null>(null)
  const crease = [inn.striker, inn.nonStriker].filter((x): x is string => !!x)
  const field = bowlingPlayers(s, inn).filter((p) => !crease.includes(p))
  const ball = (k: Dismissal, more: Partial<{ out: string; fielders: string[]; nextToFace: 'new' | 'survivor'; runs: number }> = {}) => {
    const { runs: r = 0, ...w } = more
    if (send({ type: 'ball', ...delivery, runs: r, boundary: false, wicket: { kind: k, out: inn.striker!, ...w } })) onClose()
  }
  const preview: BallInput = { ...effective, runs, boundary: false }
  const facing = face ?? guessNextToFace(inn, preview, out, rules)
  const tile = 'cut min-h-14 border border-line bg-black px-3 font-bold active:bg-raise'
  const back = <Button tone="ghost" className="mb-3 min-h-12 px-4 text-sm" onClick={() => { setKind(null); setFielders([]) }}>Back</Button>
  const note = effective.extra === 'noball' ? 'No ball: only these count.' : inn.freeHit ? 'Free hit: only these count.' : effective.extra === 'wide' ? 'Wide ball: only these count.' : null

  if (!kind)
    return <Sheet title="How out?" onClose={onClose}>
      {note && <p className="mb-3 font-semibold text-amber">{note}</p>}
      <div className="grid grid-cols-2 gap-2">
        {kinds.map((k) => (
          <button key={k} type="button" className={tile} onClick={() => (['caught', 'stumped', 'run_out', 'obstructing'].includes(k) ? setKind(k) : ball(k))}>{DISMISSAL_NAMES[k]}</button>
        ))}
        {delivery.extra === 'none' && !delivery.bouncer && <>
          <button type="button" className={tile} onClick={() => setKind('retired_out')}>Retired Out</button>
          <button type="button" className={tile} onClick={() => setKind('retired_hurt')}>Retired Hurt</button>
        </>}
      </div>
    </Sheet>

  if (kind === 'caught' || kind === 'stumped')
    return <Sheet title={kind === 'caught' ? 'Who caught it?' : 'Who stumped?'} onClose={onClose}>
      {back}
      <div className="grid grid-cols-2 gap-2">
        {kind === 'caught' && inn.bowler && <div className="col-span-2 grid"><PickButton id={inn.bowler} people={people} tag="Bowler: caught & bowled" onClick={() => ball('caught_bowled')} /></div>}
        {field.filter((p) => p !== inn.bowler).map((p) => <PickButton key={p} id={p} people={people} onClick={() => ball(kind, { fielders: [p] })} />)}
        <button type="button" className={tile} onClick={() => ball(kind, { fielders: [SUBSTITUTE] })}>Substitute</button>
      </div>
    </Sheet>

  if (kind === 'retired_out' || kind === 'retired_hurt' || kind === 'obstructing')
    return <Sheet title={kind === 'obstructing' ? 'Who is out?' : 'Who is retiring?'} onClose={onClose}>
      {back}
      {kind === 'retired_hurt' && <p className="mb-3 text-dim">Not a wicket. They can come back later.</p>}
      <div className="grid grid-cols-2 gap-2">
        {crease.map((p) => <PickButton key={p} id={p} people={people} onClick={() => {
          if (kind === 'obstructing') ball('obstructing', { out: p })
          else if (send({ type: 'retire', player: p, kind: kind === 'retired_hurt' ? 'hurt' : 'out' })) onClose()
        }} />)}
      </div>
    </Sheet>

  const survivor = crease.find((p) => p !== out)
  return <Sheet title="Run out" onClose={onClose}>
    {back}
    <fieldset className="mb-4"><legend className="mb-2 font-bold">Who is out?</legend>
      <div className="grid grid-cols-2 gap-2">{crease.map((p) => <PickButton key={p} id={p} people={people} selected={out === p} onClick={() => { setOut(p); setFace(null) }} />)}</div></fieldset>
    <fieldset className="mb-4"><legend className="mb-2 font-bold">Completed runs</legend>
      <div className="grid grid-cols-4 gap-2">{[0, 1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={runs === n} onClick={() => { setRuns(n); setFace(null) }} className={cx('cut title min-h-12 border text-2xl', runs === n ? 'border-bright bg-bright text-black' : 'border-line bg-black')}>{n}</button>)}</div></fieldset>
    <fieldset className="mb-4"><legend className="mb-2 font-bold">Fielder <span className="font-normal text-dim">(up to two)</span></legend>
      <div className="grid grid-cols-2 gap-2">
        {[...field, SUBSTITUTE].map((p) => <PickButton key={p} id={p} people={people} selected={fielders.includes(p)} onClick={() => setFielders((f) => (f.includes(p) ? f.filter((x) => x !== p) : [...f.slice(-1), p]))} />)}
      </div></fieldset>
    {survivor && <fieldset className="mb-5"><legend className="mb-2 font-bold">Who faces the next ball?</legend>
      <Tabs label="Who faces next" value={facing} onChange={setFace} options={[['new', 'New batter'], ['survivor', people.name(survivor)]]} /></fieldset>}
    <Button tone="danger" className="w-full" onClick={() => ball('run_out', { out, runs, fielders, nextToFace: facing })}>Confirm run out</Button>
  </Sheet>
}
