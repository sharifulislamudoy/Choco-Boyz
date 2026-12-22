import * as m from 'framer-motion/m'
import { ArrowLeft, ArrowLeftRight, Ellipsis, Share2, TriangleAlert, Undo2, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ConflictSheet, SyncBadge } from '../components/shell'
import { BallChip, Scorecard } from '../components/Scorecard'
import { Button, buttonClass, Confirm, cx, Sheet, Stepper } from '../components/ui'
import {
  availableBatters, bowlerBlockedReason, bowlingPlayers, currentInnings, type EventBody, formatOvers, type Innings, matchLines, POINTS,
  type MatchState, type PlayerId, rate, strikeRate,
} from '../engine'
import { stateOf, usePlayers } from '../lib/data'
import type { Match } from '../lib/db'
import { celebrate, tap } from '../lib/feedback'
import { isScorer, useMatch } from '../lib/matchStore'
import { requireLogin, toast, usePrefs, useSession } from '../lib/session'
import { shareScorecard } from '../lib/share'
import { takeOver } from '../lib/sync'
import { Openers, PickButton } from '../setup/Openers'
import { BallLog } from './BallLog'
import { Burst } from './Burst'
import { ExtraSheet, type OpenSheet, type People, type Send, WicketSheet } from './Sheets'

function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let gone = false
    const ask = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return
      try {
        lock = await navigator.wakeLock.request('screen')
        if (gone) void lock.release()
      } catch { /* refused, for example on low battery */ }
    }
    void ask()
    document.addEventListener('visibilitychange', ask)
    return () => { gone = true; document.removeEventListener('visibilitychange', ask); void lock?.release() }
  }, [])
}

export default function Score() {
  const { id = '' } = useParams()
  const { match, state: s, missing, load, act, undo, replaceEvents, burst, saved } = useMatch()
  useSession((x) => x.mode)
  const people = usePlayers()
  const nav = useNavigate()
  const [sheet, setSheet] = useState<OpenSheet | null>(null)
  const [conflict, setConflict] = useState(true)
  useWakeLock()
  useEffect(() => { void load(id) }, [id, load])
  useEffect(() => { document.title = 'Scoring · Choco Boyz Cricket' }, [])

  if (missing) return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="title mb-4 text-4xl">Match not found</h1><Link to="/start" className={buttonClass()}>Start a match</Link></div></main>
  if (!match || !s || match.id !== id) return null
  const inn = currentInnings(s)

  if (!isScorer(match)) {
    return (
      <main className="mx-auto grid min-h-dvh max-w-md place-items-center p-6 text-center">
        <div><img src="/brand/hex.webp" alt="" width={160} height={178} className="mx-auto mb-4" />
          <h1 className="title mb-2 text-4xl text-gold">Another phone is scoring</h1>
          <p className="mb-6 text-dim">Only one device can score at a time. You can watch, or take over from here.</p>
          <div className="grid gap-2"><Link to={`/match/${id}`} className={buttonClass()}>Watch live</Link>
            <Button tone="dark" onClick={async () => { if (await requireLogin()) try { await takeOver(id) } catch { toast('Connect to the internet and try again', 'bad') } }}>Take over scoring</Button></div></div>
        {match.conflict && conflict && <ConflictSheet match={match} onClose={() => setConflict(false)} />}
      </main>
    )
  }

  const send: Send = (body) => {
    const error = act(body)
    if (error) { toast(error, 'bad'); return false }
    tap()
    return true
  }
  const doUndo = () => { undo(); tap() }
  const close = () => setSheet(null)

  return (
    <div className="flex h-dvh flex-col lg:grid lg:h-auto lg:min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(22rem,26rem)_minmax(0,1.15fr)] lg:grid-rows-[auto_1fr] lg:gap-x-5 lg:px-5">
      <Header match={match} s={s} inn={inn} saved={saved} />
      {s.phase === 'finished'
        ? <div className="min-h-0 flex-1 overflow-y-auto lg:col-span-3 lg:overflow-visible"><Winner match={match} s={s} people={people} onUndo={doUndo} send={send} onLog={() => setSheet({ kind: 'log' })} /></div>
        : s.phase === 'start_innings' || s.phase === 'tie_decision'
          ? <div className="min-h-0 flex-1 overflow-y-auto lg:col-span-3 lg:overflow-visible"><Break s={s} people={people} send={send} onUndo={doUndo} /></div>
          : inn && <>
              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 lg:overflow-visible lg:px-0 lg:py-4">
                {s.issues.length > 0 && <button type="button" onClick={() => setSheet({ kind: 'log' })} className="cut mb-2 flex min-h-12 w-full items-center gap-2 border border-wicket bg-pit px-3 text-left font-bold"><TriangleAlert aria-hidden className="shrink-0 text-wicket" />{s.issues.length} step{s.issues.length > 1 ? 's need' : ' needs'} fixing. Tap to fix.</button>}
                <Live s={s} inn={inn} people={people} />
              </div>
              <div className="border-t border-gold-lo bg-pit p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:mt-4 lg:self-start lg:border lg:cut lg:p-4">
                {s.phase === 'new_batter' ? <NewBatter s={s} inn={inn} people={people} send={send} onUndo={doUndo} />
                  : s.phase === 'new_bowler' ? <NewBowler s={s} inn={inn} people={people} send={send} onUndo={doUndo} />
                  : <Pad s={s} inn={inn} send={send} open={setSheet} onUndo={doUndo} canUndo={match.events.length > 1} />}
              </div>
              <div className="hidden min-w-0 py-4 lg:block"><Scorecard s={s} people={people} /></div>
            </>}

      {sheet?.kind === 'wicket' && inn?.striker && <WicketSheet s={s} people={people} delivery={sheet.delivery} onClose={close} send={send} />}
      {sheet && ['wide', 'noball', 'bye', 'legbye', 'bounce', 'more_runs'].includes(sheet.kind) && (
        <ExtraSheet kind={sheet.kind as 'wide'} s={s} onClose={close} send={send} onWicket={(delivery) => setSheet({ kind: 'wicket', delivery })} />
      )}
      {sheet?.kind === 'more' && inn && <More s={s} inn={inn} send={send} open={setSheet} onClose={close} onLeave={() => nav('/')} matchId={match.id} />}
      {sheet?.kind === 'bowler' && inn && <ChangeBowler s={s} inn={inn} people={people} send={send} onClose={close} />}
      {sheet?.kind === 'log' && <BallLog s={s} events={match.events} people={people} onClose={close} onChange={replaceEvents} />}
      {match.conflict && conflict && <ConflictSheet match={match} onClose={() => setConflict(false)} />}
      <Burst hit={burst} />
    </div>
  )
}

function Header({ match, s, inn, saved }: { match: Match; s: MatchState; inn: Innings | null; saved: boolean }) {
  const { sound, set } = usePrefs()
  const { rules, teams } = s.setup
  const per = rules.ballsPerOver
  const chasing = inn && inn.target !== null && !inn.closed
  const need = chasing ? inn.target! - inn.runs : 0
  const left = inn ? inn.oversLimit * per - inn.legalBalls : 0
  return (
    <header className="border-b-4 bg-black px-3 pb-2 pt-[max(0.25rem,env(safe-area-inset-top))] lg:col-span-3 lg:px-0" style={{ borderColor: inn ? teams[inn.batting].color : '#f5c542' }}>
      <div className="flex items-center gap-1">
        <Link to="/" aria-label="Leave scoring. The match is saved." className="-ml-2 grid size-12 shrink-0 place-items-center text-gold"><ArrowLeft aria-hidden /></Link>
        <img src="/brand/hex-sm.webp" alt="" width={30} height={33} />
        <p className="ml-1 min-w-0 flex-1 truncate text-sm font-bold">{teams[0].name} <span className="text-dim">v</span> {teams[1].name}</p>
        {match.demo ? <span className="text-xs font-semibold text-dim">Demo match</span> : <SyncBadge saved={saved && !match.dirty} />}
        <button type="button" aria-pressed={sound} aria-label="Sound" onClick={() => set({ sound: !sound })} className="-mr-2 grid size-12 shrink-0 place-items-center text-dim">{sound ? <Volume2 aria-hidden className="text-gold" /> : <VolumeX aria-hidden />}</button>
      </div>
      {inn && s.phase !== 'finished' && (
        <div className="flex items-end justify-between gap-3" data-testid="score">
          <div className="min-w-0"><p className="truncate text-sm font-semibold text-dim">{teams[inn.batting].name}{inn.superOver && ' · Super Over'}</p>
            <p className="title num pb-1.5 text-6xl text-bright">{inn.runs}/{inn.wickets}</p></div>
          <div className="shrink-0 text-right">
            <p className="title num text-3xl">{formatOvers(inn.legalBalls, per)}<span className="text-xl text-dim"> / {inn.oversLimit}</span></p>
            {chasing
              ? <p className="num text-sm"><b className="text-gold">Need {need} off {left}</b></p>
              : <p className="num text-sm text-dim">Run rate <b className="text-cream">{rate(inn.runs, inn.legalBalls, per)}</b></p>}
          </div>
        </div>
      )}
      {chasing && <p className="num mt-1 flex justify-between text-sm text-dim"><span>Target <b className="text-cream">{inn.target}</b></span><span>Rate <b className="text-cream">{rate(inn.runs, inn.legalBalls, per)}</b></span><span>Required <b className="text-cream">{rate(need, left, per)}</b></span></p>}
    </header>
  )
}

const Bat = () => <svg viewBox="0 0 24 24" width="18" height="18" role="img" aria-label="On strike" className="shrink-0 fill-bright"><path d="M19.8 2.1l2.1 2.1-5 5-2.1-2.1zM14 7.6l2.4 2.4-8.8 10.2c-.9 1-2.4 1-3.3 0l-.6-.6c-.9-.9-.9-2.4 0-3.3z" /></svg>

function Live({ s, inn, people }: { s: MatchState; inn: Innings; people: People }) {
  const per = s.setup.rules.ballsPerOver
  const over = inn.overs[inn.overs.length - 1]
  const pair = [inn.striker, inn.nonStriker].filter((x): x is string => !!x).sort((a, b) => inn.batters.findIndex((x) => x.id === a) - inn.batters.findIndex((x) => x.id === b))
  const bowler = inn.bowlers.find((b) => b.id === inn.bowler)
  const stand = inn.partnerships[inn.partnerships.length - 1]
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => { strip.current?.scrollTo({ left: 9999 }) }, [over?.balls.length])
  const cell = 'num px-1 py-1.5 text-right'
  return (
    <div className="space-y-2 lg:space-y-4">
      {inn.freeHit && <m.p initial={{ scale: 0.8 }} animate={{ scale: 1 }} className="cut title bg-amber py-1.5 text-center text-2xl text-black">Free hit</m.p>}
      <table className="cut w-full table-fixed border-separate border-spacing-0 overflow-hidden border border-line bg-pit text-sm">
        <thead><tr className="text-xs text-dim"><th className="w-[46%] px-2.5 pt-1.5 text-left font-semibold">Batting</th>{['R', 'B', '4s', '6s'].map((h) => <th key={h} className="px-1 pt-1.5 text-right font-semibold">{h}</th>)}<th className="w-[16%] px-2 pt-1.5 text-right font-semibold">SR</th></tr></thead>
        <tbody>{pair.map((id) => {
          const b = inn.batters.find((x) => x.id === id)!
          const on = id === inn.striker
          return <tr key={id} className={on ? 'bg-raise' : ''}><td className="px-2.5 py-1.5"><span className="flex items-center gap-1.5">{on ? <Bat /> : <span className="w-[18px]" />}<span className={cx('truncate font-bold', on && 'text-bright')}>{people.name(id)}</span></span></td>
            <td className={cx(cell, 'text-base font-extrabold')}>{b.runs}</td><td className={cell}>{b.balls}</td><td className={cell}>{b.fours}</td><td className={cell}>{b.sixes}</td><td className={cx(cell, 'pr-2')}>{strikeRate(b.runs, b.balls)}</td></tr>
        })}</tbody>
      </table>
      <div className="cut flex items-center justify-between gap-2 border border-line bg-pit px-2.5 py-2 text-sm">
        <span className="min-w-0"><span className="block text-xs font-semibold text-dim">Bowling</span><span className="block truncate font-bold">{inn.bowler ? people.name(inn.bowler) : 'Next bowler?'}</span></span>
        {inn.bowler && <span className="num shrink-0 text-right"><span className="block text-xs font-semibold text-dim">O-M-R-W · Econ</span><b>{formatOvers(bowler?.balls ?? 0, per)}-{bowler?.maidens ?? 0}-{bowler?.runs ?? 0}-{bowler?.wickets ?? 0}</b> · {rate(bowler?.runs ?? 0, bowler?.balls ?? 0, per)}</span>}
      </div>
      <div className="cut border border-line bg-pit px-2.5 py-2">
        <p className="mb-1.5 flex justify-between text-xs font-semibold text-dim"><span>{over?.complete ? `Over ${over.number} done · ${over.runs} runs` : 'This over'}{inn.bouncersThisOver > 0 && <b className="ml-2 text-amber">{inn.bouncersThisOver} bounce used</b>}</span>{stand && <span>Partnership <b className="num text-cream">{stand.runs} ({stand.balls})</b></span>}</p>
        <div ref={strip} className="flex min-h-9 gap-1.5 overflow-x-auto" aria-label="Balls this over">{over?.balls.map((b) => <m.span key={b.eventId} initial={{ scale: 0 }} animate={{ scale: 1 }}><BallChip label={b.label} tone={b.tone} /></m.span>)}</div>
      </div>
    </div>
  )
}

function Pad({ s, inn, send, open, onUndo, canUndo }: { s: MatchState; inn: Innings; send: Send; open: (o: OpenSheet) => void; onUndo: () => void; canUndo: boolean }) {
  const { byes, legByes } = s.setup.rules
  const blocked = s.issues.length > 0
  const run = 'cut title num min-h-14 border text-4xl active:scale-95 transition-transform lg:min-h-16'
  const extra = 'cut min-h-12 border border-amber/70 bg-black px-0.5 text-sm font-bold leading-tight text-amber active:bg-raise'
  const tool = 'cut flex min-h-12 items-center justify-center gap-1.5 whitespace-nowrap border border-line bg-black px-1 text-[0.8rem] font-bold active:bg-raise disabled:opacity-45'
  const score = (runs: number) => send({ type: 'ball', extra: 'none', runs, boundary: runs === 4 || runs === 6 })
  const look = (n: number) => (n === 4 ? 'border-four bg-four text-black' : n === 6 ? 'border-six bg-six text-black' : n === 0 ? 'border-line bg-raise' : 'border-gold bg-black text-bright')
  return (
    <fieldset disabled={blocked} className="space-y-1.5 disabled:opacity-60" aria-label="Score a ball">
      <div className="grid grid-cols-4 gap-1.5">
        {[0, 1, 2, 3, 4, 6].map((n) => <button key={n} type="button" aria-label={`${n} run${n === 1 ? '' : 's'}`} className={cx(run, look(n))} onClick={() => score(n)}>{n}</button>)}
        <button type="button" aria-label="Other runs" className={cx(run, 'border-line bg-black')} onClick={() => open({ kind: 'more_runs' })}>…</button>
        <button type="button" className="cut title min-h-14 bg-wicket text-xl text-black active:scale-95 lg:min-h-16 lg:text-2xl" onClick={() => open({ kind: 'wicket', delivery: { extra: 'none' } })}>Wicket</button>
      </div>
      <div className="grid auto-cols-fr grid-flow-col gap-1.5">
        <button type="button" className={extra} onClick={() => open({ kind: 'wide' })}>Wide</button>
        <button type="button" className={extra} onClick={() => open({ kind: 'noball' })}>No Ball</button>
        {byes && <button type="button" className={extra} onClick={() => open({ kind: 'bye' })}>Bye</button>}
        {legByes && <button type="button" className={extra} onClick={() => open({ kind: 'legbye' })}>Leg Bye</button>}
        <button type="button" className={extra} onClick={() => open({ kind: 'bounce' })}>1 Bounce</button>
      </div>
      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" className={tool} disabled={!canUndo} onClick={onUndo}><Undo2 aria-hidden size={18} />Undo</button>
        <button type="button" className={tool} disabled={!inn.nonStriker} onClick={() => send({ type: 'swap' })}><ArrowLeftRight aria-hidden size={16} />Swap Strike</button>
        <button type="button" className={tool} onClick={() => open({ kind: 'more' })}><Ellipsis aria-hidden size={18} />More</button>
      </div>
    </fieldset>
  )
}

const UndoButton = ({ onUndo }: { onUndo: () => void }) => <Button tone="ghost" className="min-h-12 px-3 text-sm" onClick={onUndo}><Undo2 aria-hidden size={18} />Undo</Button>

function NewBatter({ s, inn, people, send, onUndo }: { s: MatchState; inn: Innings; people: People; send: Send; onUndo: () => void }) {
  const [timedOut, setTimedOut] = useState(false)
  const list = availableBatters(s, inn)
  return (
    <section aria-label="Next batter">
      <div className="mb-2 flex items-center justify-between gap-2"><h2 className="title text-2xl text-gold">{timedOut ? 'Who was timed out?' : 'Next batter'}</h2><UndoButton onUndo={onUndo} /></div>
      <div className="grid max-h-[38dvh] grid-cols-2 gap-1.5 overflow-y-auto">
        {list.map((p) => <PickButton key={p} id={p} people={people} tag={inn.batters.some((b) => b.id === p) ? 'Retired hurt, can return' : p === inn.bowler ? 'Bowling now' : undefined}
          onClick={() => { if (send(timedOut ? { type: 'timed_out', player: p } : { type: 'batter', player: p })) setTimedOut(false) }} />)}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        <Button tone="ghost" className="px-2 text-sm" onClick={() => setTimedOut(!timedOut)}>{timedOut ? 'Back' : 'Timed out'}</Button>
        <Button tone="ghost" className="px-2 text-sm" onClick={() => send({ type: 'end_innings' })}>Nobody left: end innings</Button>
      </div>
    </section>
  )
}

function BowlerList({ s, inn, people, pick }: { s: MatchState; inn: Innings; people: People; pick: (p: PlayerId, override: boolean) => void }) {
  const [any, setAny] = useState(false)
  const per = s.setup.rules.ballsPerOver
  const team = bowlingPlayers(s, inn).filter((p) => p !== inn.bowler)
  const reasons = new Map(team.map((p) => [p, bowlerBlockedReason(s, inn, p)]))
  const none = team.every((p) => reasons.get(p))
  return (
    <>
      <div className="grid max-h-[34dvh] grid-cols-2 gap-1.5 overflow-y-auto">
        {team.map((p) => {
          const why = reasons.get(p) ?? null
          const b = inn.bowlers.find((x) => x.id === p)
          const hard = why === 'Batting now'
          return <PickButton key={p} id={p} people={people} disabled={hard || (!!why && !any)} reason={why} tag={b ? `${formatOvers(b.balls, per)} ov, ${b.runs}/${b.wickets}` : 'Not bowled yet'} onClick={() => pick(p, !!why)} />
        })}
      </div>
      {none && !any && <Button tone="dark" className="mt-2 w-full text-sm" onClick={() => setAny(true)}>Nobody is allowed. Bend the rule</Button>}
    </>
  )
}

function NewBowler({ s, inn, people, send, onUndo }: { s: MatchState; inn: Innings; people: People; send: Send; onUndo: () => void }) {
  const over = inn.overs[inn.overs.length - 1]
  const mid = !!over && !over.complete
  return (
    <section aria-label="Next bowler">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0"><h2 className="title text-2xl text-gold">Next bowler</h2>
          {over && <p className="num text-sm text-dim">{mid ? 'To finish this over' : `Over ${over.number}: ${over.runs} run${over.runs === 1 ? '' : 's'}${over.wickets ? `, ${over.wickets} wicket${over.wickets > 1 ? 's' : ''}` : ''} by ${over.bowlers.map(people.name).join(', ')}`}</p>}</div>
        <UndoButton onUndo={onUndo} />
      </div>
      <BowlerList s={s} inn={inn} people={people} pick={(player, override) => send({ type: 'bowler', player, ...(override ? { override } : {}) })} />
    </section>
  )
}

function ChangeBowler({ s, inn, people, send, onClose }: { s: MatchState; inn: Innings; people: People; send: Send; onClose: () => void }) {
  return <Sheet title="Change bowler" onClose={onClose}><p className="mb-3 text-dim">For an injury during the over. Each bowler keeps the balls they bowled.</p>
    <BowlerList s={s} inn={inn} people={people} pick={(player, override) => { if (send({ type: 'bowler', player, midOver: true, ...(override ? { override } : {}) })) onClose() }} /></Sheet>
}

function More({ s, inn, send, open, onClose, onLeave, matchId }: { s: MatchState; inn: Innings; send: Send; open: (o: OpenSheet) => void; onClose: () => void; onLeave: () => void; matchId: string }) {
  const [ask, setAsk] = useState<'end' | 'abandon' | 'penalty' | null>(null)
  const [runs, setRuns] = useState(5)
  const row = 'cut min-h-14 w-full border border-line bg-black px-4 text-left font-bold active:bg-raise'
  const go = (b: EventBody) => { if (send(b)) onClose() }
  return (
    <Sheet title="More" onClose={onClose}>
      <div className="grid gap-2">
        <button type="button" className={row} onClick={() => open({ kind: 'log' })}>Edit a past ball</button>
        <button type="button" className={row} onClick={() => open({ kind: 'bowler' })}>Change bowler</button>
        <button type="button" className={row} onClick={() => open({ kind: 'wicket', delivery: { extra: 'none' } })}>Retire a batter</button>
        <button type="button" className={row} onClick={() => setAsk('penalty')}>Penalty runs</button>
        <Link to={`/match/${matchId}`} className={cx(row, 'flex items-center lg:hidden')}>Full scorecard</Link>
        <button type="button" className={row} onClick={onLeave}>Leave and continue later</button>
        <button type="button" className={row} onClick={() => setAsk('end')}>End innings</button>
        <button type="button" className={cx(row, 'text-wicket')} onClick={() => setAsk('abandon')}>Abandon match</button>
      </div>
      {ask === 'penalty' && <Sheet title="Penalty runs" onClose={() => setAsk(null)}><p className="text-dim">Added to {s.setup.teams[inn.batting].name}.</p><Stepper label="Runs" value={runs} min={1} max={20} onChange={setRuns} /><Button className="mt-3 w-full" onClick={() => go({ type: 'penalty', runs })}>Add {runs}</Button></Sheet>}
      {ask === 'end' && <Confirm title="End innings?" text={`${s.setup.teams[inn.batting].name} will finish on ${inn.runs}/${inn.wickets}. You can undo this.`} action="End innings" onClose={() => setAsk(null)} onConfirm={() => go({ type: 'end_innings' })} />}
      {ask === 'abandon' && <Confirm title="Abandon match?" text="The match ends with no result. What was scored still counts in player stats. You can undo this." action="Abandon" onClose={() => setAsk(null)} onConfirm={() => go({ type: 'abandon' })} />}
    </Sheet>
  )
}

function Break({ s, people, send, onUndo }: { s: MatchState; people: People; send: Send; onUndo: () => void }) {
  const inn = currentInnings(s)
  const next = s.next
  const { teams, rules } = s.setup
  if (s.phase === 'tie_decision')
    return <div className="mx-auto max-w-xl px-4 py-8 text-center"><h1 className="title text-7xl text-gold">Tied!</h1><p className="mb-6 mt-2 text-lg">Both teams made {inn?.runs}. What now?</p>
      <div className="grid gap-2"><Button onClick={() => send({ type: 'tie_decision', choice: 'super_over' })}>Play a Super Over</Button><Button tone="dark" onClick={() => send({ type: 'tie_decision', choice: 'tie' })}>Leave it tied</Button><Button tone="ghost" onClick={onUndo}><Undo2 aria-hidden size={18} />Undo last ball</Button></div></div>
  if (!next) return null
  const overs = next.superOver ? 1 : rules.overs
  const top = inn && [...inn.batters].sort((a, b) => b.runs - a.runs)[0]
  const best = inn && [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
  return (
    <div className="mx-auto max-w-3xl px-4 py-5">
      {inn && next.target !== null ? (
        <m.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="cut mb-6 border border-gold bg-pit p-4 text-center">
          <h1 className="font-semibold text-dim">{teams[inn.batting].name} finished on {inn.runs}/{inn.wickets}</h1>
          <p className="title my-2 text-5xl text-bright">Target {next.target}</p>
          <p className="num">{teams[next.batting].name} need {next.target} from {overs * rules.ballsPerOver} balls, {rate(next.target, overs * rules.ballsPerOver, rules.ballsPerOver)} an over.</p>
          {top && best && <p className="num mt-2 text-sm text-dim">Best: {people.name(top.id)} {top.runs} ({top.balls}) · {people.name(best.id)} {best.wickets}/{best.runs}</p>}
        </m.section>
      ) : <h1 className="title mb-5 text-center text-5xl text-gold">{next.superOver ? 'Super Over' : 'First innings'}</h1>}
      <Openers key={s.innings.length} setup={s.setup} batting={next.batting} people={people} onStart={(o) => send({ type: 'innings_start', batting: next.batting, ...o })} />
      <Button tone="ghost" className="mt-3 w-full" onClick={onUndo}><Undo2 aria-hidden size={18} />Undo last ball</Button>
    </div>
  )
}

const CONFETTI = ['#ffd60a', '#f5c542', '#fff1b8', '#ff9f0a', '#2ed3ff', '#b26bff', '#2ee676', '#e8e8e8']

function Winner({ match, s, people, onUndo, send, onLog }: { match: Match; s: MatchState; people: People; onUndo: () => void; send: Send; onLog: () => void }) {
  const r = s.result!
  const lines = matchLines(stateOf(match)).sort((a, b) => b.total - a.total)
  const star = lines.find((l) => l.potm)
  const won = r.winner !== null
  useEffect(() => { if (won) celebrate('win') }, [won])
  return (
    <div className="relative">
      {won && <div aria-hidden className="pointer-events-none fixed inset-0 z-10 overflow-hidden motion-reduce:hidden">
        {Array.from({ length: 60 }, (_, i) => <span key={i} className="absolute top-0 h-3 w-2 animate-[fall_linear_both]" style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % 8], animationDuration: `${2.6 + (i % 7) * 0.4}s`, animationDelay: `${(i % 12) * 0.16}s`, '--dx': `${((i * 53) % 120) - 60}px`, '--r': `${360 + ((i * 97) % 720)}deg` } as React.CSSProperties} />)}
      </div>}
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="text-center">
          <div className="relative mx-auto mb-2 w-44 md:w-56">
            <img src="/brand/hex.webp" alt="" width={224} height={249} />
            {won && <m.div initial={{ scale: 0, rotate: -30, y: 50 }} animate={{ scale: 1, rotate: 0, y: 0 }} transition={{ type: 'spring', stiffness: 170, damping: 11, delay: 0.25 }} className="absolute -bottom-3 -right-5"><Trophy /></m.div>}
          </div>
          <m.h1 initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 14 }} className="title gold-text py-1 text-6xl [overflow-wrap:anywhere] md:text-7xl" data-testid="result-title">{won ? s.setup.teams[r.winner!].name : r.type === 'tie' ? 'Match tied' : 'No result'}</m.h1>
          {won && <p className="mt-1 text-xl font-bold" data-testid="result">{r.text}</p>}
          <p className="num mt-2 text-dim">{s.innings.map((i) => `${s.setup.teams[i.batting].name} ${i.runs}/${i.wickets}${i.superOver ? ' (SO)' : ''}`).join(' · ')}</p>
        </div>
        {r.type !== 'no_result' && star && (
          <section className="cut my-6 border border-gold bg-pit p-4">
            <h2 className="mb-2 font-bold text-gold">Player of the Match</h2>
            <PickButton id={star.id} people={people} selected tag={`${star.total} points · ${star.runs} runs · ${star.wickets} wickets`} onClick={() => {}} />
            <label className="mt-3 block text-sm text-dim">Change
              <select className="field mt-1" value={star.id} onChange={(e) => send({ type: 'potm', player: e.target.value })}>{lines.map((l) => <option key={l.id} value={l.id}>{people.name(l.id)} ({l.total - (l.potm ? POINTS.playerOfMatch : 0)})</option>)}</select></label>
          </section>
        )}
        <div className="my-6 grid grid-cols-2 gap-2">
          <Button className="px-2" onClick={() => void shareScorecard(match, s, people.name)}><Share2 aria-hidden size={18} />Share</Button>
          <Link to="/start" className={buttonClass('dark', 'px-2')}>New match</Link>
          <Button tone="ghost" className="px-2 text-sm" onClick={onUndo}><Undo2 aria-hidden size={18} />Undo last step</Button>
          <Button tone="ghost" className="px-2 text-sm" onClick={onLog}>Edit a past ball</Button>
        </div>
        <Scorecard s={s} people={people} />
      </div>
    </div>
  )
}

function Trophy() {
  return (
    <svg viewBox="0 0 64 72" width="92" aria-hidden>
      <defs><linearGradient id="tr" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff1b8" /><stop offset=".4" stopColor="#f5c542" /><stop offset="1" stopColor="#7a5518" /></linearGradient></defs>
      <g fill="url(#tr)" stroke="#000" strokeWidth="1.5" strokeLinejoin="bevel"><path d="M12 10H2v8c0 9 6 15 14 16l-1-6c-4-1-7-5-7-10v-2h5zM52 10h10v8c0 9-6 15-14 16l1-6c4-1 7-5 7-10v-2h-5z" /><path d="M12 4h40v18c0 13-8 22-20 22S12 35 12 22z" /><path d="M28 43h8v11h-8z" /><path d="M18 54h28l4 6v8H14v-8z" /></g>
      <path d="M32 12l3 7 7 .6-5.400 4.600 1.700 7L32 27.500 25.700 31.200l1.700-7L22 19.600l7-.6z" fill="#000" />
    </svg>
  )
}
