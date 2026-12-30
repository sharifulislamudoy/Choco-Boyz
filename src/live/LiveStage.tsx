import { useEffect, useMemo, useRef, useState } from 'react'
import type { BallRecord, Dismissal, MatchState } from '../engine'
import { commentary } from '../lib/commentary'
import type { Match } from '../lib/db'
import { type Clip, drawLive, entersAt, lengthOf, type LiveArt, loadLiveArt, type How, tellAt, WIPE } from './film'

const HOW: Partial<Record<Dismissal, How>> = { bowled: 'bowled', caught: 'caught', caught_bowled: 'returned', lbw: 'struck', stumped: 'stumped', run_out: 'run_out', hit_wicket: 'other' }

export function clipOf(s: MatchState, match: Match, b: BallRecord): Clip {
  if (b.wicket) {
    const inn = s.innings.find((i) => i.overs.some((o) => o.balls.includes(b)))
    // Nobody comes in after the last wicket or the last ball, or when the last batter goes on alone.
    const next = !!inn && !inn.closed && (s.phase === 'new_batter' || !!(inn.striker && inn.nonStriker))
    return { kind: 'out', how: HOW[b.wicket.kind] ?? 'struck', duck: inn?.batters.find((x) => x.id === b.wicket!.out)?.runs === 0, next }
  }
  const e = match.events.find((x) => x.id === b.eventId)
  if (e?.type !== 'ball') return { kind: 'dot' }
  if (e.boundary && e.extra !== 'wide' && (e.runs === 4 || e.runs === 6)) return { kind: e.runs === 6 ? 'six' : 'four' }
  if (e.runs > 0) return { kind: 'runs', runs: e.boundary ? 1 : e.runs }
  return { kind: e.extra === 'wide' ? 'wide' : 'dot' }
}

const COLOR: Record<BallRecord['tone'], string> = { dot: 'text-cream', run: 'text-cream', four: 'text-four', six: 'text-six', wicket: 'text-wicket', extra: 'text-amber' }
let pictures: Promise<LiveArt> | null = null

/** What just happened, played as a short film for everybody who follows the match. */
export function LiveStage({ match, s, name, className = '' }: { match: Match; s: MatchState; name: (id: string) => string; className?: string }) {
  const live = match.status === 'live'
  const balls = useMemo(() => s.innings.flatMap((i) => i.overs.flatMap((o) => o.balls)), [s])
  const last = balls.at(-1)
  const known = useRef<Set<string> | null>(null)
  const [show, setShow] = useState<{ id: string; clip: Clip } | null>(null)
  const [art, setArt] = useState<LiveArt | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const on = live || !!show

  useEffect(() => {
    // Only a ball that was never seen before is played: not the ones from before opening the page, and no undone ones.
    const first = !known.current
    const fresh = !first && last && !known.current!.has(last.eventId)
    known.current ??= new Set()
    for (const b of balls) known.current.add(b.eventId)
    if (fresh) setShow({ id: last.eventId, clip: clipOf(s, match, last) })
  }, [balls, last, match, s])

  useEffect(() => {
    if (!on) return
    let gone = false
    pictures ??= loadLiveArt()
    pictures.then((x) => { if (!gone) setArt(x) }, () => { pictures = null })
    return () => { gone = true }
  }, [on])

  useEffect(() => {
    if (!on) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const el = canvas.current, c = el?.getContext('2d')
    const length = show ? lengthOf(show.clip) + WIPE : Infinity
    let raf = 0, t = show ? -WIPE : WIPE, before = 0, w = 0, h = 0, seen = true
    if (!el || !c || !art || still) {
      if (el && c && art) { fit(); drawLive(c, art, w, h, null) }
      const timer = show && setTimeout(() => setShow(null), 3500)
      return () => { if (timer) clearTimeout(timer) }
    }
    function fit() {
      const dpr = Math.min(devicePixelRatio || 1, 2)
      w = el!.clientWidth; h = el!.clientHeight
      el!.width = Math.round(w * dpr); el!.height = Math.round(h * dpr)
      c!.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const frame = (now: number) => {
      if (before) t += Math.min(0.06, (now - before) / 1000)
      before = now
      if (t >= length) { setShow(null); return }
      // Nothing is drawn for a stage that is scrolled away; the film itself goes on.
      if (seen) drawLive(c, art, w, h, show?.clip ?? null, t)
      raf = requestAnimationFrame(frame)
    }
    const watch = new ResizeObserver(() => { fit(); drawLive(c, art, w, h, show?.clip ?? null, t) })
    const eye = new IntersectionObserver(([x]) => { seen = x!.isIntersecting })
    fit(); watch.observe(el); eye.observe(el)
    raf = requestAnimationFrame(frame)
    return () => { cancelAnimationFrame(raf); watch.disconnect(); eye.disconnect() }
  }, [art, show, on])

  const line = useMemo(() => (last ? commentary(s, match.events, name).at(-1)?.overs.flatMap((o) => o.lines).findLast((l) => l.ball) : undefined), [last, s, match.events, name])
  if (!on) return null
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const told = show && !still ? tellAt(show.clip) + WIPE : 0
  // The scorer may choose the next batter only while the film is running.
  const enters = show ? entersAt(show.clip) : null
  const inn = s.innings.at(-1)
  const fell = match.events.findIndex((e) => e.id === show?.id)
  const chosen = match.events.slice(fell + 1).find((e) => e.type === 'batter')
  const incoming = chosen?.type === 'batter' ? inn?.batters.find((x) => x.id === chosen.player) : undefined
  const duck = show?.clip.kind === 'out' && show.clip.duck
  return (
    <figure data-testid="live-stage" data-clip={show?.clip.kind ?? 'waiting'} className={`cut relative m-0 overflow-hidden border border-line bg-black ${className}`}>
      <canvas ref={canvas} aria-hidden className="block aspect-[16/10] w-full sm:aspect-[2/1]" />
      <span className="absolute left-2.5 top-2.5 flex items-center gap-1.5 bg-black/70 px-2 py-0.5 text-xs font-bold text-cream"><span aria-hidden className="size-2 animate-[pulse-op_1.2s_infinite] rounded-full bg-wicket" />Live</span>
      {show && line?.ball && (
        <p key={show.id} aria-hidden className="pointer-events-none absolute inset-x-0 top-[9%] text-center">
          <span className={`title inline-block animate-[call-in_1.45s_both] text-[clamp(3rem,17vw,7rem)] leading-none ${COLOR[line.ball.tone]}`} style={{ animationDelay: `${told}s`, WebkitTextStroke: '0.05em #000', paintOrder: 'stroke fill', filter: 'drop-shadow(0 3px 0 #000)' }}>{duck ? 'Duck!' : line.call}</span>
        </p>
      )}
      {show && enters !== null && !still && (
        <p key={`${show.id}-next`} className="pointer-events-none absolute inset-x-0 top-[3%] animate-[fade-late_.4s_both] text-center" style={{ animationDelay: `${enters + WIPE + 0.45}s` }}>
          <span className="block text-xs font-bold text-gold sm:text-sm">New batter</span>
          {incoming && <span className="title block px-4 text-[clamp(1.5rem,7.5vw,3.25rem)] leading-none text-cream [text-shadow:0_2px_0_#000]">{name(incoming.id)}</span>}
        </p>
      )}
      <figcaption className="border-t border-line bg-pit px-3 py-2.5 text-sm font-semibold">
        {line?.ball ? <span key={line.id} className={show ? 'block animate-[fade-late_.3s_both]' : 'block'} style={show ? { animationDelay: `${told}s` } : undefined}><span className="num mr-2 text-gold">{line.ball.over}</span>{line.text}, <b className={COLOR[line.ball.tone]}>{line.call}</b>{line.detail && <span className="text-dim"> {line.detail}</span>}</span> : 'Waiting for the first ball'}
      </figcaption>
    </figure>
  )
}
