import * as m from 'framer-motion/m'
import { Check, Pencil, Plus, RotateCcw, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { PlayerForm } from '../components/PlayerForm'
import { PlayerImport } from '../components/PlayerImport'
import { Page } from '../components/shell'
import { Avatar, Button, Confirm, cx, Empty, Sheet, Stepper, Toggle } from '../components/ui'
import { defaultMaxOvers, type EventBody, type Rules, type Side } from '../engine'
import { deleteMatch, loadHouseRules, rememberTeam, saveHouseRules, stateOf, useMatches, usePlayers } from '../lib/data'
import { db, deviceId, type Player, uuid } from '../lib/db'
import { isScorer } from '../lib/matchStore'
import { requireLogin, toast } from '../lib/session'
import { queueSync } from '../lib/sync'
import { useLiveQuery } from 'dexie-react-hooks'
import { draftToSetup, useDraft } from './draft'
import { Openers } from './Openers'
import { Teams } from './Teams'

const STEPS = ['Players', 'Teams', 'Overs', 'Toss', 'Openers']

export default function Setup() {
  const step = useDraft((s) => s.step)
  const patch = useDraft((s) => s.patch)
  const rulesLoaded = useDraft((s) => s.rulesLoaded)
  const { matches } = useMatches()
  const nav = useNavigate()
  const [skipResume, setSkipResume] = useState(false)
  const live = matches.find((x) => x.status === 'live' && isScorer(x))

  useEffect(() => {
    void requireLogin().then((ok) => { if (!ok) nav('/') })
  }, [nav])
  useEffect(() => {
    if (!rulesLoaded) void loadHouseRules().then((rules) => patch({ rules: { ...rules, maxOversPerBowler: defaultMaxOvers(rules.overs) }, rulesLoaded: true }))
  }, [rulesLoaded, patch])
  useEffect(() => { scrollTo(0, 0) }, [step])

  return (
    <Page title={STEPS[step]!}>
      <ol className="mb-5 grid grid-cols-5 gap-1.5" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s}>
            <button type="button" disabled={i >= step} onClick={() => patch({ step: i })} aria-current={i === step ? 'step' : undefined} className="w-full pb-2 pt-1 disabled:cursor-default">
              <span className={cx('mb-1.5 block h-1.5 cut-sm', i < step ? 'bg-gold' : i === step ? 'bg-bright' : 'bg-line')} />
              <span className={cx('text-xs font-semibold', i === step ? 'text-bright' : 'text-dim')}>{s}</span>
            </button>
          </li>
        ))}
      </ol>
      {step === 0 && <PickPlayers />}
      {step === 1 && <><Button tone="ghost" className="mb-3 px-4 text-sm" onClick={() => patch({ step: 0 })}><Pencil aria-hidden size={16} />Edit players</Button><Teams onNext={() => patch({ step: 2 })} /></>}
      {step === 2 && <OversStep />}
      {step === 3 && <TossStep />}
      {step === 4 && <OpenersStep />}
      {live && !skipResume && (
        <ResumeSheet text={(() => { const s = stateOf(live); const i = s.innings.at(-1); return i ? `${live.setup.teams[i.batting].name} ${i.runs}/${i.wickets}` : 'Not started' })()}
          names={live.setup.teams.map((t) => t.name).join(' v ')} onResume={() => nav(`/score/${live.id}`)} onNew={() => setSkipResume(true)}
          onDelete={() => void deleteMatch(live.id)} onClose={() => nav('/')} />
      )}
    </Page>
  )
}

function ResumeSheet({ names, text, onResume, onNew, onDelete, onClose }: { names: string; text: string; onResume: () => void; onNew: () => void; onDelete: () => void; onClose: () => void }) {
  const [ask, setAsk] = useState(false)
  return (
    <Sheet title="Match not finished" onClose={onClose}>
      <p className="text-lg font-bold">{names}</p>
      <p className="mb-5 text-dim">{text}</p>
      <div className="space-y-2">
        <Button className="w-full" onClick={onResume}>Resume match</Button>
        <Button tone="dark" className="w-full" onClick={onNew}>Start a new match</Button>
        <Button tone="ghost" className="w-full" onClick={() => setAsk(true)}>Delete unfinished match</Button>
      </div>
      {ask && <Confirm title="Delete match?" text={`${names} and every ball scored in it will be removed.`} action="Delete" onConfirm={onDelete} onClose={() => setAsk(false)} />}
    </Sheet>
  )
}

function PickPlayers() {
  const { active, loading } = usePlayers()
  const { matches } = useMatches()
  const { selected, toggle, patch } = useDraft()
  const [q, setQ] = useState('')
  const [form, setForm] = useState<Player | 'new' | null>(null)
  const last = matches[0]
  const lastIds = useMemo(() => {
    const ids = new Set(last?.setup.teams.flatMap((t) => t.players))
    return active.filter((p) => ids.has(p.id)).map((p) => p.id)
  }, [last, active])
  const chosen = selected.filter((id) => active.some((p) => p.id === id))
  useEffect(() => { if (!loading && chosen.length !== selected.length) selected.filter((id) => !chosen.includes(id)).forEach(toggle) })
  const shown = active.filter((p) => `${p.name} ${p.nickname}`.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <>
      <h2 className="title mb-3 text-4xl">Who is playing today?</h2>
      <div className="mb-3 flex flex-wrap gap-2">
        <Button onClick={() => setForm('new')}><Plus aria-hidden size={20} />New Player</Button>
        <PlayerImport />
        {lastIds.length > 1 && <Button tone="dark" className="px-4" onClick={() => patch({ selected: [...new Set([...selected, ...lastIds])] })}><RotateCcw aria-hidden size={18} />Same as last match</Button>}
      </div>
      {active.length > 6 && (
        <label className="relative mb-3 block"><span className="sr-only">Search players</span><Search aria-hidden size={20} className="absolute left-3 top-3.5 text-dim" />
          <input type="search" className="field pl-10" placeholder="Search players" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      )}
      {!loading && !active.length && <Empty title="No players yet">Add everyone once. They will be here every Friday after that.</Empty>}
      <ul className="grid grid-cols-2 gap-2 pb-24 sm:grid-cols-3 lg:grid-cols-4">
        {shown.map((p) => {
          const on = selected.includes(p.id)
          return (
            <li key={p.id} className="relative min-w-0">
              <button type="button" aria-pressed={on} onClick={() => toggle(p.id)} className={cx('cut flex min-h-36 w-full flex-col items-center gap-2 border p-3 text-center transition-colors', on ? 'border-bright bg-raise' : 'border-line bg-pit')}>
                <Avatar player={p} size={60} />
                <span className="w-full"><span className="block truncate font-bold">{p.name}</span><span className="block truncate text-xs text-dim">{p.nickname || p.role}</span></span>
              </button>
              {on && <m.span initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} className="hex gold-metal pointer-events-none absolute left-2 top-2 grid h-8 w-7 place-items-center text-black"><Check aria-hidden size={18} strokeWidth={4} /></m.span>}
              <button type="button" aria-label={`Edit ${p.name}`} onClick={() => setForm(p)} className="absolute right-0 top-0 grid size-12 place-items-center text-dim hover:text-cream"><Pencil aria-hidden size={17} /></button>
            </li>
          )
        })}
      </ul>
      {!!active.length && !shown.length && <p className="text-dim">Nobody matches “{q}”.</p>}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-black p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-xl items-center gap-4">
          <p aria-live="polite" className="shrink-0"><span className="title text-4xl text-gold">{chosen.length}</span> <span className="text-dim">selected</span></p>
          <Button className="flex-1" disabled={chosen.length < 3} onClick={() => patch({ step: 1 })}>{chosen.length < 3 ? 'Pick at least 3' : 'Make teams'}</Button>
        </div>
      </div>
      {form && <PlayerForm player={form === 'new' ? undefined : form} onClose={() => setForm(null)} onSaved={(id) => { if (form === 'new') toggle(id) }} />}
    </>
  )
}

function OversStep() {
  const d = useDraft()
  const r = d.rules
  const set = (p: Partial<Rules>) => d.patch({ rules: { ...r, ...p } })
  const setOvers = (overs: number) => set({ overs, maxOversPerBowler: defaultMaxOvers(overs) })
  const presets = [5, 6, 8, 10, 12, 15, 20]
  const short = ([0, 1] as Side[]).filter((i) => (d.teams[i].players.length + (d.common ? 1 : 0)) * r.maxOversPerBowler < r.overs)
  return (
    <div className="mx-auto max-w-2xl">
      <h2 className="title mb-3 text-4xl">How many overs?</h2>
      <div className="mb-3 grid grid-cols-4 gap-2">
        {presets.map((o) => (
          <button key={o} type="button" aria-pressed={r.overs === o} onClick={() => setOvers(o)} className={cx('cut title min-h-14 border text-3xl', r.overs === o ? 'border-bright bg-bright text-black' : 'border-line bg-pit')}>{o}</button>
        ))}
      </div>
      <div className="cut mb-4 border border-line bg-pit px-4 py-2">
        <Stepper label="Overs" value={r.overs} min={1} max={50} onChange={setOvers} />
        <Stepper label="Max overs per bowler" value={r.maxOversPerBowler} min={1} max={r.overs} onChange={(n) => set({ maxOversPerBowler: n })} />
      </div>
      {short.length > 0 && (
        <p role="alert" className="cut mb-4 border border-amber bg-pit p-3 font-semibold text-amber">
          {short.map((i) => d.teams[i].name).join(' and ')} {short.length > 1 ? 'do' : 'does'} not have enough bowlers for {r.overs} overs with this limit. Raise it to {Math.ceil(r.overs / Math.min(...short.map((i) => d.teams[i].players.length + (d.common ? 1 : 0))))}.
        </p>
      )}
      <details className="cut mb-6 border border-line bg-pit px-4">
        <summary className="flex min-h-14 cursor-pointer items-center font-bold text-gold">House rules</summary>
        <div className="divide-y divide-line pb-2">
          <Toggle label="LBW" checked={r.lbw} onChange={(lbw) => set({ lbw })} />
          <Toggle label="Byes" checked={r.byes} onChange={(byes) => set({ byes })} />
          <Toggle label="Leg byes" checked={r.legByes} onChange={(legByes) => set({ legByes })} />
          <Toggle label="Free hit after a no-ball" checked={r.freeHit} onChange={(freeHit) => set({ freeHit })} />
          <Toggle label="Last batter can bat alone" checked={r.lastBatterAlone} onChange={(lastBatterAlone) => set({ lastBatterAlone })} />
          <Stepper label="Runs for a wide" value={r.wideRuns} min={0} max={5} onChange={(wideRuns) => set({ wideRuns })} />
          <Stepper label="Runs for a no-ball" value={r.noBallRuns} min={0} max={5} onChange={(noBallRuns) => set({ noBallRuns })} />
          <Stepper label="High balls allowed per over" value={r.bouncerLimit} min={0} max={6} onChange={(bouncerLimit) => set({ bouncerLimit })} />
          <Stepper label="Balls per over" value={r.ballsPerOver} min={4} max={8} onChange={(ballsPerOver) => set({ ballsPerOver })} />
        </div>
      </details>
      <Button className="w-full" onClick={() => { void saveHouseRules(r).then(queueSync); d.patch({ step: 3 }) }}>Next: toss</Button>
    </div>
  )
}

function TossStep() {
  const d = useDraft()
  const [open, setOpen] = useState(false)
  const [winner, setWinner] = useState<Side | null>(null)
  const done = d.toss
  const big = 'cut title min-h-24 min-w-0 border-2 px-3 text-3xl [overflow-wrap:anywhere]'
  return (
    <div className="mx-auto max-w-xl py-4 text-center">
      <img src="/brand/hex.webp" alt="" width={200} height={223} className="mx-auto mb-5 w-40 md:w-52" />
      {done ? (
        <m.div key={`${done.winner}${done.decision}`} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}>
          <p className="title text-4xl text-gold [overflow-wrap:anywhere] md:text-5xl">{d.teams[done.winner].name}</p>
          <p className="mb-6 mt-2 text-xl font-semibold">won the toss and chose to {done.decision}</p>
          <div className="grid gap-2">
            <Button onClick={() => d.patch({ step: 4 })}>Next: openers</Button>
            <Button tone="ghost" onClick={() => { setWinner(null); setOpen(true) }}>Change toss</Button>
          </div>
        </m.div>
      ) : (
        <>
          <h2 className="title mb-2 text-4xl">Flip your coin</h2>
          <p className="mb-6 text-dim">Then enter who won.</p>
          <Button className="w-full text-xl" onClick={() => setOpen(true)}>Toss</Button>
        </>
      )}
      {open && (
        <Sheet title={winner === null ? 'Who won the toss?' : 'Batting or bowling?'} onClose={() => { setOpen(false); setWinner(null) }}>
          {winner === null ? (
            <div className="grid grid-cols-2 gap-3">
              {([0, 1] as const).map((i) => <button key={i} type="button" className={cx(big, 'bg-black')} style={{ borderColor: d.teams[i].color }} onClick={() => setWinner(i)}>{d.teams[i].name}</button>)}
            </div>
          ) : (
            <m.div initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }}>
              <p className="mb-3 font-semibold text-gold">{d.teams[winner].name} won.</p>
              <div className="grid grid-cols-2 gap-3">
                {(['bat', 'bowl'] as const).map((c) => <button key={c} type="button" className={cx(big, 'border-gold bg-black')} onClick={() => { d.patch({ toss: { winner, decision: c } }); setOpen(false); setWinner(null) }}>{c === 'bat' ? 'Batting' : 'Bowling'}</button>)}
              </div>
            </m.div>
          )}
        </Sheet>
      )}
    </div>
  )
}

function OpenersStep() {
  const d = useDraft()
  const people = usePlayers()
  const nav = useNavigate()
  const players = useLiveQuery(() => db.players.toArray())
  if (!d.toss) return <Button onClick={() => d.patch({ step: 3 })}>Enter the toss first</Button>
  const setup = draftToSetup(d)
  return (
    <Openers setup={setup} batting={setup.battingFirst} people={people} label="Start match" onStart={async (o) => {
      if (!(await requireLogin())) return
      const start: EventBody = { type: 'innings_start', batting: setup.battingFirst, ...o }
      const id = uuid()
      const now = Date.now()
      const demo = players?.some((p) => p.demo && setup.teams.some((t) => t.players.includes(p.id)))
      await db.matches.add({
        id, createdAt: now, updatedAt: now, status: 'live', setup, events: [{ ...start, id: uuid() }], deleted: false, dirty: 1, synced: [], owner: deviceId,
        ...(demo ? { demo: true } : {}),
      })
      await Promise.all(setup.teams.map((t) => rememberTeam(t.name, t.color)))
      queueSync()
      toast(`${setup.teams[0].name} v ${setup.teams[1].name}. Play!`, 'good')
      nav(`/score/${id}`, { replace: true })
      // Same teams and rules are ready for the next match; only the toss is new.
      d.patch({ step: 0, toss: null })
    }} />
  )
}
