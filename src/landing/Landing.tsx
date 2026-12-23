import { useInView } from 'framer-motion'
import * as m from 'framer-motion/m'
import { Pencil, Play, Plus, Settings as Gear } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { PlayerForm } from '../components/PlayerForm'
import { PlayerImport } from '../components/PlayerImport'
import { InstallButton, SyncBadge } from '../components/shell'
import { MatchCard } from '../components/MatchCard'
import { Avatar, Button, buttonClass, Empty } from '../components/ui'
import { careers, currentInnings, formatOvers } from '../engine'
import { finishedIn, stateOf, useMatches, usePlayers } from '../lib/data'
import type { Match, Player } from '../lib/db'
import { isScorer } from '../lib/matchStore'
import { requireLogin, useSession } from '../lib/session'
import { useLivePoll } from '../lib/useLive'
import { HeroBall } from './HeroBall'
import { Moments } from './Moments'
import { Rankings } from './Rankings'

const LINKS = [['moments', 'Moments'], ['squad', 'Squad'], ['rankings', 'Rankings'], ['matches', 'Matches']] as const

export function Landing() {
  const { matches, loading } = useMatches()
  const people = usePlayers()
  useLivePoll(matches)
  useEffect(() => { document.title = 'Choco Boyz | Friday Cricket: Live Scores, Photos and Rankings' }, [])
  const live = matches.find((x) => x.status === 'live' && Date.now() - x.createdAt < 12 * 3600_000)
  return (
    <>
      <a href="#moments" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-bright focus:p-3 focus:text-black">Skip to content</a>
      <header className="sticky top-0 z-30 border-b border-line bg-black pt-[env(safe-area-inset-top)]">
        <nav className="wrap-x flex min-h-16 items-center gap-2" aria-label="Main">
          <a href="#top" aria-label="Choco Boyz, top of page" className="mr-auto flex items-center gap-2.5"><img src="/brand/cb-sm.webp" alt="" width={46} height={46} /><span className="title hidden text-2xl min-[420px]:block">Choco Boyz</span></a>
          {LINKS.map(([id, t]) => <a key={id} href={`#${id}`} className="hidden min-h-12 items-center px-3 font-semibold text-dim hover:text-cream lg:flex">{t}</a>)}
          <Link to="/settings" aria-label="Settings" className="grid size-12 place-items-center text-dim hover:text-cream"><Gear aria-hidden size={22} /></Link>
          <InstallButton short className="px-3.5" />
          <Link to="/start" className={buttonClass('gold', 'px-4')}>Start Match</Link>
        </nav>
      </header>
      <main id="top">
        <section className="relative overflow-hidden border-b border-line">
          <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,#3a2a0c_0%,#0d0b07_45%,#000_75%)] md:bg-[radial-gradient(ellipse_at_72%_45%,#3a2a0c_0%,#0d0b07_42%,#000_70%)]" />
          <div className="wrap-x relative grid items-center gap-x-6 pb-10 md:min-h-[calc(100dvh-4rem)] md:grid-cols-[1.05fr_1fr] md:py-8">
            <div className="mx-auto -mb-10 w-[min(74vw,38dvh)] md:order-2 md:mb-0 md:w-full"><HeroBall /></div>
            <div className="relative text-center md:text-left">
              <h1 className="title gold-text pb-2 text-[clamp(4.6rem,23vw,8rem)] leading-[0.82]! md:text-[clamp(7rem,13.5vw,12.5rem)]">Choco{' '}<br />Boyz</h1>
              <p className="mt-3 text-lg font-semibold md:text-xl">Every Friday. One Pitch. No Mercy.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-3 md:justify-start">
                <Link to="/start" className={buttonClass('gold', 'min-h-14 px-7 text-lg')}><Play aria-hidden size={20} className="fill-black" />Start Match</Link>
                <InstallButton className="min-h-14" />
              </div>
              <div className="mt-8 min-h-24">{live ? <LiveCard match={live} people={people} /> : <Countdown />}</div>
            </div>
          </div>
        </section>
        <Section id="moments"><Moments /></Section>
        <Section id="squad" tint><Squad people={people} matches={matches} /></Section>
        <Section id="rankings"><Rankings /></Section>
        <Section id="matches" tint>
          <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h2 className="title text-5xl md:text-7xl">Recent matches</h2>{matches.length > 0 && <Link to="/history" className="flex min-h-12 items-center font-bold text-gold underline underline-offset-4">All matches</Link>}</div>
          {!loading && !matches.length && <Empty title="Nothing played yet" action={<Link to="/start" className={buttonClass()}>Start Match</Link>}>Your first result will show up here with its full scorecard.</Empty>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{matches.slice(0, 6).map((x) => <li key={x.id} className="min-w-0"><MatchCard match={x} people={people} /></li>)}</ul>
        </Section>
      </main>
      <footer className="border-t border-line py-10">
        <div className="wrap-x flex flex-col items-center gap-4 text-center md:flex-row md:text-left">
          <img src="/brand/hex.webp" alt="Choco Boyz cricket emblem" width={90} height={100} loading="lazy" />
          <div className="md:mr-auto"><p className="title text-2xl">Choco Boyz</p><p className="max-w-lg text-dim">Choco Boyz is a group of friends who play cricket every Friday. See you on the pitch.</p></div>
          <SyncBadge /><Link to="/history" className="flex min-h-12 items-center px-2 font-semibold">History</Link><Link to="/settings" className="flex min-h-12 items-center px-2 font-semibold">Settings</Link>
        </div>
      </footer>
    </>
  )
}

function Section({ id, tint, children }: { id: string; tint?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-16 py-14 md:py-24 ${tint ? 'border-y border-line bg-[linear-gradient(#0d0b07,#000)]' : ''}`}>
      <m.div className="wrap-x" initial={{ opacity: 0, y: 36 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -60px' }} transition={{ duration: 0.5 }}>{children}</m.div>
    </section>
  )
}

function Countdown() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  if (now.getDay() === 5) return <p className="title text-4xl text-bright">It’s Friday. Match day!</p>
  const friday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((5 - now.getDay() + 7) % 7))
  const left = Math.max(0, Math.floor((friday.getTime() - now.getTime()) / 1000))
  const parts: [number, string][] = [[Math.floor(left / 86400), 'days'], [Math.floor(left / 3600) % 24, 'hours'], [Math.floor(left / 60) % 60, 'min'], [left % 60, 'sec']]
  return (
    <div role="timer" aria-label="Time until next Friday">
      <p className="mb-2 font-semibold text-dim">Next Friday in</p>
      <div className="flex justify-center gap-4 md:justify-start">{parts.map(([n, t]) => <span key={t} className="min-w-13 text-center"><span className="title num block text-5xl text-bright">{String(n).padStart(2, '0')}</span><span className="text-xs text-dim">{t}</span></span>)}</div>
    </div>
  )
}

function LiveCard({ match, people }: { match: Match; people: ReturnType<typeof usePlayers> }) {
  const s = stateOf(match)
  const inn = currentInnings(s)
  if (!inn) return null
  return (
    <Link to={isScorer(match) ? `/score/${match.id}` : `/match/${match.id}`} className="cut mx-auto block max-w-md border border-wicket bg-pit p-4 text-left md:mx-0">
      <p className="flex items-center gap-2 text-sm font-bold text-wicket"><span aria-hidden className="size-2.5 animate-[pulse-op_1.2s_infinite] rounded-full bg-wicket" />Live now</p>
      <p className="flex items-baseline justify-between gap-3"><span className="title min-w-0 truncate text-2xl">{match.setup.teams[inn.batting].name}</span><span className="title num text-5xl text-bright">{inn.runs}/{inn.wickets}</span></p>
      <p className="num flex justify-between gap-3 text-sm text-dim"><span className="truncate">{[inn.striker, inn.nonStriker].filter((x): x is string => !!x).map((p) => `${people.name(p)} ${inn.batters.find((b) => b.id === p)?.runs ?? 0}`).join(' · ')}</span><span className="shrink-0">{formatOvers(inn.legalBalls, match.setup.rules.ballsPerOver)} / {inn.oversLimit} ov</span></p>
    </Link>
  )
}

function CountUp({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const seen = useInView(ref, { once: true })
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!seen) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setN(to); return }
    const start = performance.now()
    let raf = requestAnimationFrame(function step(t) {
      const p = Math.min(1, Math.max(0, (t - start) / 900))
      setN(Math.round(to * (1 - (1 - p) ** 3)))
      if (p < 1) raf = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(raf)
  }, [seen, to])
  return <span ref={ref} className="num">{n}</span>
}

function Squad({ people, matches }: { people: ReturnType<typeof usePlayers>; matches: Match[] }) {
  const [form, setForm] = useState<Player | 'new' | null>(null)
  const canEdit = useSession((x) => x.mode === 'local' || x.loggedIn)
  const stats = useMemo(() => careers(finishedIn(matches, 'all')), [matches])
  const add = async () => { if (await requireLogin()) setForm('new') }
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h2 className="title text-5xl md:text-7xl">The squad</h2>{people.active.length > 0 && <div className="flex flex-wrap gap-2"><PlayerImport /><Button tone="dark" onClick={() => void add()}><Plus aria-hidden size={20} />New Player</Button></div>}</div>
      {!people.loading && !people.active.length && <Empty title="Empty dressing room" action={<div className="flex flex-wrap justify-center gap-2"><PlayerImport /><Button onClick={() => void add()}><Plus aria-hidden size={20} />New Player</Button></div>}>Add the boys, with photos and jersey numbers.</Empty>}
      <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
        {people.active.map((p) => <li key={p.id} className="relative min-w-0"><PlayerCard p={p} c={stats.get(p.id)} />
          {canEdit && <button type="button" aria-label={`Edit ${p.name}`} onClick={async () => { if (await requireLogin()) setForm(p) }} className="absolute left-0 top-0 grid size-12 place-items-center text-gold hover:text-bright"><Pencil aria-hidden size={18} /></button>}</li>)}
      </ul>
      {form && <PlayerForm player={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
    </>
  )
}

function PlayerCard({ p, c }: { p: Player; c?: ReturnType<typeof careers> extends Map<string, infer C> ? C : never }) {
  const ref = useRef<HTMLAnchorElement>(null)
  const tilt = (x: number, y: number) => { if (ref.current) ref.current.style.transform = `perspective(700px) rotateX(${-y * 12}deg) rotateY(${x * 14}deg)` }
  return (
    <Link ref={ref} to={`/players/${p.id}`} onPointerMove={(e) => { if (e.pointerType !== 'mouse' || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const r = e.currentTarget.getBoundingClientRect(); tilt((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5) }} onPointerLeave={() => tilt(0, 0)}
      className="cut relative block h-full overflow-hidden border border-line bg-panel p-3 text-center transition-transform duration-150 hover:border-gold">
      {p.jersey && <span className="title num absolute right-2.5 top-2 text-2xl text-gold-lo md:text-4xl" aria-label={`Jersey ${p.jersey}`}>{p.jersey}</span>}
      <Avatar player={p} size={88} />
      <h3 className="title mt-2 truncate py-0.5 text-2xl">{p.name}</h3>
      <p className="mb-3 truncate text-sm text-dim">{p.nickname ? `“${p.nickname}” · ` : ''}{p.role}</p>
      <dl className="grid grid-cols-4 border-t border-line pt-2">{([['Mat', c?.matches], ['Runs', c?.runs], ['Wkt', c?.wickets], ['Ct', c?.catches]] as const).map(([t, v]) => <div key={t} className="flex flex-col-reverse"><dt className="text-xs text-dim">{t}</dt><dd className="title text-2xl text-gold"><CountUp to={v ?? 0} /></dd></div>)}</dl>
    </Link>
  )
}
