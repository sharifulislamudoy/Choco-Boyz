import { useId, useState } from 'react'
import { Link } from 'react-router'
import { bestPlayers, formatOvers, type MatchState, matchLines, type PlayerId, type PlayerLine, POINTS, potmCandidates } from '../engine'
import type { usePlayers } from '../lib/data'
import { PickButton } from '../setup/Openers'
import { Avatar, Sheet } from './ui'

type People = ReturnType<typeof usePlayers>
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

/** Player of the Match as the trophy of the day, with the two best performances of either team below it. */
export function Awards({ s, people, onChange, className }: { s: MatchState; people: People; onChange?: (id: PlayerId) => void; className?: string }) {
  const [choosing, setChoosing] = useState(false)
  const lines = matchLines(s)
  const star = lines.find((l) => l.potm)
  if (!star) return null
  const { batter, bowler } = bestPlayers(lines)
  const per = s.setup.rules.ballsPerOver
  const side = s.result?.winner ?? star.sides[0]!
  const did = [star.balls > 0 && `${star.runs} (${star.balls})`, star.ballsBowled > 0 && `${star.wickets}/${star.conceded}`, star.catches > 0 && plural(star.catches, 'catch').replace('catchs', 'catches')].filter(Boolean)
  return (
    <section aria-label="Awards" className={className}>
      <div className="relative overflow-hidden border-y border-gold bg-[radial-gradient(ellipse_at_50%_30%,#6b4a10_0%,#2a1d07_48%,#0d0b07_78%)] px-3 pb-4 pt-5 text-center" data-testid="potm">
        <div aria-hidden className="absolute left-1/2 top-24 size-[44rem] -translate-x-1/2 -translate-y-1/2 animate-[spin-slow_60s_linear_infinite] opacity-25 [background:repeating-conic-gradient(#f5c542_0deg_4deg,transparent_4deg_15deg)] [mask-image:radial-gradient(circle,#000_10%,transparent_55%)]" />
        <div className="relative mx-auto grid h-36 w-60 place-items-center">
          <Laurel />
          <Avatar player={people.byId.get(star.id)} size={104} />
        </div>
        <h2 className="relative mx-auto -mt-5 w-fit"><Ribbon>Player of the Match</Ribbon></h2>
        <p className="title gold-text relative mt-2 py-1 text-5xl [overflow-wrap:anywhere]"><Link to={`/players/${star.id}`}>{people.name(star.id)}</Link></p>
        <p className="relative text-sm font-semibold text-dim">{s.setup.teams[side].name}</p>
        <p className="num title relative mt-1.5 flex flex-wrap justify-center gap-x-4 text-2xl text-cream">{did.map((x, i) => <span key={i}>{x}</span>)}</p>
        {onChange && <button type="button" onClick={() => setChoosing(true)} className="relative -mb-2 min-h-12 px-4 text-sm font-bold text-gold underline underline-offset-4">Change</button>}
      </div>
      {(batter || bowler) && <div className="mt-2 grid grid-cols-2 gap-2">
        {batter && <Best title="Best Batter" l={batter} people={people} big={String(batter.runs)} small={`off ${plural(batter.balls, 'ball')}`} />}
        {bowler && <Best title="Best Bowler" l={bowler} people={people} big={`${bowler.wickets}/${bowler.conceded}`} small={`in ${formatOvers(bowler.ballsBowled, per)} overs`} />}
      </div>}
      {choosing && <Sheet title="Player of the Match" onClose={() => setChoosing(false)}>
        <p className="mb-3 text-dim">{s.result?.winner === null ? 'The match was tied, so anyone can win it.' : `From ${s.setup.teams[side].name}, the winning team. The best points win unless you choose someone else.`}</p>
        <div className="grid grid-cols-2 gap-2">{potmCandidates(s, lines).map((l) => ({ l, p: l.total - (l.potm ? POINTS.playerOfMatch : 0) })).sort((a, b) => b.p - a.p).map(({ l, p }) => <PickButton key={l.id} id={l.id} people={people} selected={l.potm} tag={plural(p, 'point')} onClick={() => { onChange?.(l.id); setChoosing(false) }} />)}</div>
      </Sheet>}
    </section>
  )
}

function Best({ title, l, people, big, small }: { title: string; l: PlayerLine; people: People; big: string; small: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 border-y border-line bg-pit px-2 py-2.5">
      <Avatar player={people.byId.get(l.id)} size={42} metal="silver-metal" />
      <div className="min-w-0"><h3 className="text-xs font-bold text-gold">{title}</h3><p className="truncate font-bold">{people.name(l.id)}</p>
        <p className="num text-xs text-dim"><b className="title mr-1 text-xl text-cream">{big}</b>{small}</p></div>
    </div>
  )
}

function Ribbon({ children }: { children: string }) {
  return (
    <span className="relative inline-block">
      <span aria-hidden className="absolute -left-4 top-1.5 h-full w-8 bg-gold-lo [clip-path:polygon(0_0,100%_0,100%_100%,0_100%,35%_50%)]" /><span aria-hidden className="absolute -right-4 top-1.5 h-full w-8 bg-gold-lo [clip-path:polygon(0_0,100%_0,65%_50%,100%_100%,0_100%)]" />
      <span className="title gold-metal relative block px-4 py-1.5 text-xl text-black">{children}</span>
    </span>
  )
}

/** Two branches of leaves around the portrait. */
function Laurel() {
  const id = useId()
  const leaves = Array.from({ length: 9 }, (_, i) => {
    const a = ((118 + i * 14.5) * Math.PI) / 180
    return { x: 120 + Math.cos(a) * 82, y: 70 + Math.sin(a) * 66, turn: 118 + i * 14.5 + 90, k: 1 - i * 0.045 }
  })
  const leaf = 'M0 0C6-7 17-8 26 0C17 5 7 5 0 0Z'
  return (
    <svg aria-hidden viewBox="0 0 240 144" className="absolute inset-0 size-full">
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff1b8" /><stop offset=".5" stopColor="#f5c542" /><stop offset="1" stopColor="#8a601c" /></linearGradient></defs>
      {[1, -1].map((dir) => <g key={dir} transform={dir < 0 ? 'translate(240 0) scale(-1 1)' : undefined} fill={`url(#${id})`} stroke="#3a2707" strokeWidth=".6">
        {leaves.map((l, i) => <g key={i} transform={`translate(${l.x} ${l.y}) scale(${l.k})`}><path d={leaf} transform={`rotate(${l.turn - 34})`} /><path d={leaf} transform={`rotate(${l.turn + 34})`} /></g>)}
      </g>)}
    </svg>
  )
}

export function Trophy() {
  return (
    <svg viewBox="0 0 64 72" width="92" aria-hidden>
      <defs><linearGradient id="tr" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff1b8" /><stop offset=".4" stopColor="#f5c542" /><stop offset="1" stopColor="#7a5518" /></linearGradient></defs>
      <g fill="url(#tr)" stroke="#000" strokeWidth="1.5" strokeLinejoin="bevel"><path d="M12 10H2v8c0 9 6 15 14 16l-1-6c-4-1-7-5-7-10v-2h5zM52 10h10v8c0 9-6 15-14 16l1-6c4-1 7-5 7-10v-2h-5z" /><path d="M12 4h40v18c0 13-8 22-20 22S12 35 12 22z" /><path d="M28 43h8v11h-8z" /><path d="M18 54h28l4 6v8H14v-8z" /></g>
      <path d="M32 12l3 7 7 .6-5.400 4.600 1.700 7L32 27.500 25.700 31.200l1.700-7L22 19.600l7-.6z" fill="#000" />
    </svg>
  )
}
