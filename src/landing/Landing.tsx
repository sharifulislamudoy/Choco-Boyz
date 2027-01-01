import { Eye, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { InstallButton, SyncBadge } from '../components/shell'
import { buttonClass } from '../components/ui'
import { currentInnings, formatOvers } from '../engine'
import { stateOf, useMatches, usePlayers } from '../lib/data'
import type { Match } from '../lib/db'
import { isScorer } from '../lib/matchStore'
import { useVisits } from '../lib/visits'
import { afterIntro } from '../intro/state'
import { LiveStage } from '../live/LiveStage'
import { HeroBall } from './HeroBall'

export function Landing() {
  const { matches } = useMatches()
  const people = usePlayers()
  const live = matches.find((x) => x.status === 'live' && Date.now() - x.createdAt < 12 * 3600_000)
  return (
    <>
      <section className="relative grid flex-1 items-center overflow-hidden">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,#3a2a0c_0%,#0d0b07_45%,#000_75%)] md:bg-[radial-gradient(ellipse_at_72%_45%,#3a2a0c_0%,#0d0b07_42%,#000_70%)]" />
        <div className="wrap-x relative grid items-center gap-x-6 pb-10 lg:min-h-[calc(100dvh-4rem)] md:grid-cols-[1.05fr_1fr] md:py-8">
          <div className="mx-auto -mb-10 w-[min(66vw,32dvh)] md:order-2 md:mb-0 md:w-full"><HeroBall /></div>
          <div className="relative text-center md:text-left">
            <h1 className="title gold-text pb-2 text-[clamp(4.6rem,23vw,8rem)] leading-[0.82]! md:text-[clamp(7rem,13.5vw,12.5rem)]">Choco{' '}<br />Boyz</h1>
            <p className="mt-3 text-lg font-semibold md:text-xl">Every Friday. One Pitch. No Mercy.</p>
            <VisitCount />
            <div className="mt-4 flex flex-wrap justify-center gap-2 md:justify-start md:gap-3">
              <Link to="/start" className={buttonClass('gold', 'min-h-14 px-4 sm:px-7 sm:text-lg')}><Play aria-hidden size={20} className="fill-black" />Start Match</Link>
              <InstallButton className="min-h-14 px-4 sm:px-5" />
            </div>
            <div className="mt-6 min-h-24 md:mt-8">{live ? <LiveCard match={live} people={people} /> : <Countdown />}</div>
          </div>
        </div>
      </section>
      <footer className="border-t border-line py-10">
        <div className="wrap-x flex flex-col items-center gap-4 text-center md:flex-row md:text-left">
          <img src="/brand/hex.webp" alt="Choco Boyz cricket emblem" width={90} height={100} loading="lazy" />
          <div className="md:mr-auto"><p className="title text-2xl">Choco Boyz</p><p className="max-w-lg text-dim">Choco Boyz is a group of friends who play cricket every Friday. See you on the pitch.</p></div>
          <SyncBadge /><Link to="/settings" className="flex min-h-12 items-center px-2 font-semibold">Settings</Link>
        </div>
      </footer>
    </>
  )
}

/** How often the site was opened. Its place is kept free, so nothing jumps when the number arrives. */
function VisitCount() {
  const total = useVisits((s) => s.total)
  const [shown, setShown] = useState(0)
  useEffect(() => {
    if (total === null) return
    let raf = 0, gone = false
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches
    void afterIntro.then(() => {
      if (gone) return
      const start = performance.now()
      const step = (now: number) => {
        const k = quick ? 1 : Math.min(1, Math.max(0, (now - start) / 1100))
        setShown(Math.round(total * (1 - (1 - k) ** 3)))
        if (k < 1) raf = requestAnimationFrame(step)
      }
      raf = requestAnimationFrame(step)
    })
    return () => { gone = true; cancelAnimationFrame(raf) }
  }, [total])
  return (
    <div className="mt-4 flex min-h-12 justify-center md:min-h-14 md:justify-start">
      {total !== null && (
        <p className="flex animate-[fade-late_.5s_both] items-center gap-3">
          <span aria-hidden className="gold-metal grid size-12 shrink-0 place-items-center rounded-full text-black md:size-14"><Eye className="size-6 md:size-7" strokeWidth={2.3} /></span>
          <span aria-hidden className="title num gold-text text-5xl md:text-6xl">{shown.toLocaleString('en-US')}</span>
          <span aria-hidden className="text-left font-semibold leading-tight text-dim">{total === 1 ? 'visit' : 'visits'}<br />so far</span>
          <span className="sr-only">{total.toLocaleString('en-US')} visits so far</span>
        </p>
      )}
    </div>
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
  const mine = isScorer(match)
  if (!inn) return null
  return (
    <Link to={mine ? `/score/${match.id}` : `/match/${match.id}`} className="cut mx-auto block max-w-md border border-wicket bg-pit p-4 text-left md:mx-0">
      {!mine && <LiveStage key={match.id} match={match} s={s} name={people.name} className="mb-3" />}
      <p className="flex items-center gap-2 text-sm font-bold text-wicket"><span aria-hidden className="size-2.5 animate-[pulse-op_1.2s_infinite] rounded-full bg-wicket" />Live now</p>
      <p className="flex items-baseline justify-between gap-3"><span className="title min-w-0 truncate text-2xl">{match.setup.teams[inn.batting].name}</span><span className="title num text-5xl text-bright">{inn.runs}/{inn.wickets}</span></p>
      <p className="num flex justify-between gap-3 text-sm text-dim"><span className="truncate">{[inn.striker, inn.nonStriker].filter((x): x is string => !!x).map((p) => `${people.name(p)} ${inn.batters.find((b) => b.id === p)?.runs ?? 0}`).join(' · ')}</span><span className="shrink-0">{formatOvers(inn.legalBalls, match.setup.rules.ballsPerOver)} / {inn.oversLimit} ov</span></p>
    </Link>
  )
}
