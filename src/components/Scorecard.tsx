import { useMemo, useState } from 'react'
import { dismissalText, formatOvers, type Innings, type MatchState, other, type PlayerId, rate, strikeRate, totalExtras } from '../engine'
import type { usePlayers } from '../lib/data'
import { cx } from './ui'

type People = Pick<ReturnType<typeof usePlayers>, 'name'>

export const TONE = {
  dot: 'bg-raise text-cream', run: 'bg-silver text-black', four: 'bg-four text-black', six: 'bg-six text-black',
  wicket: 'bg-wicket text-black', extra: 'bg-amber text-black',
} as const

export function BallChip({ label, tone, small }: { label: string; tone: keyof typeof TONE; small?: boolean }) {
  return <span className={cx('cut-sm num inline-grid shrink-0 place-items-center whitespace-nowrap px-1.5 font-extrabold', small ? 'h-7 min-w-7 text-xs' : 'h-9 min-w-9 text-sm', TONE[tone])}>{label}</span>
}

const th = 'px-1.5 py-2 text-right text-xs font-semibold text-dim first:pl-3 first:text-left last:pr-3'
const td = 'num px-1.5 py-2 text-right align-top first:pl-3 first:text-left last:pr-3'

function InningsCard({ s, inn, people }: { s: MatchState; inn: Innings; people: People }) {
  const per = s.setup.rules.ballsPerOver
  const team = s.setup.teams[inn.batting]
  const didNotBat = team.players.filter((p) => !inn.batters.some((b) => b.id === p))
  const tag = (id: PlayerId, side = inn.batting) => (s.setup.teams[side].captain === id ? ' (c)' : '')
  return (
    <section className="cut overflow-hidden border border-line bg-pit" aria-label={`${team.name} innings`}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 border-b-4 px-3 py-3" style={{ borderColor: team.color }}>
        <h3 className="title min-w-0 text-2xl [overflow-wrap:anywhere]">{team.name}{inn.superOver && ' · Super Over'}</h3>
        <p className="title num text-3xl text-gold">{inn.runs}/{inn.wickets} <span className="text-lg text-dim">({formatOvers(inn.legalBalls, per)})</span></p>
      </header>
      <table className="w-full table-fixed text-sm">
        <thead><tr><th className={cx(th, 'w-[44%]')}>Batting</th><th className={th}>R</th><th className={th}>B</th><th className={th}>4s</th><th className={th}>6s</th><th className={cx(th, 'w-[15%]')}>SR</th></tr></thead>
        <tbody className="divide-y divide-line/60">
          {inn.batters.map((b) => (
            <tr key={b.id}>
              <td className={td}><span className="block truncate font-bold">{people.name(b.id)}{tag(b.id)}</span><span className="block text-xs text-dim">{b.status === 'batting' ? 'batting' : dismissalText(b, people.name)}</span></td>
              <td className={cx(td, 'font-extrabold text-gold')}>{b.runs}</td><td className={td}>{b.balls}</td><td className={td}>{b.fours}</td><td className={td}>{b.sixes}</td><td className={td}>{strikeRate(b.runs, b.balls)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="space-y-1 border-y border-line px-3 py-2.5 text-sm">
        <p><b>Extras {totalExtras(inn)}</b> <span className="text-dim">(wd {inn.extras.wides}, nb {inn.extras.noBalls}, b {inn.extras.byes}, lb {inn.extras.legByes}{inn.extras.penalty ? `, pen ${inn.extras.penalty}` : ''})</span></p>
        <p><b>Run rate</b> <span className="text-dim">{rate(inn.runs, inn.legalBalls, per)}</span></p>
        {didNotBat.length > 0 && <p><b>{inn.closed ? 'Did not bat' : 'Yet to bat'}</b> <span className="text-dim">{didNotBat.map(people.name).join(', ')}</span></p>}
      </div>
      <table className="w-full table-fixed text-sm">
        <thead><tr><th className={cx(th, 'w-[40%]')}>Bowling</th><th className={th}>O</th><th className={th}>M</th><th className={th}>R</th><th className={th}>W</th><th className={cx(th, 'w-[16%]')}>Econ</th></tr></thead>
        <tbody className="divide-y divide-line/60">
          {inn.bowlers.map((b) => (
            <tr key={b.id}><td className={cx(td, 'truncate font-bold')}>{people.name(b.id)}{tag(b.id, other(inn.batting))}</td><td className={td}>{formatOvers(b.balls, per)}</td><td className={td}>{b.maidens}</td><td className={td}>{b.runs}</td><td className={cx(td, 'font-extrabold text-gold')}>{b.wickets}</td><td className={td}>{rate(b.runs, b.balls, per)}</td></tr>
          ))}
        </tbody>
      </table>
      {inn.fallOfWickets.length > 0 && (
        <div className="border-t border-line px-3 py-2.5 text-sm"><h4 className="mb-1 font-bold">Fall of wickets</h4>
          <p className="text-dim">{inn.fallOfWickets.map((f) => `${f.score}/${f.wicket} ${people.name(f.player)} (${f.over})`).join(' · ')}</p></div>
      )}
      {inn.partnerships.some((p) => p.balls || p.runs) && (
        <div className="border-t border-line px-3 py-2.5 text-sm"><h4 className="mb-1 font-bold">Partnerships</h4>
          <ul className="space-y-1.5">
            {inn.partnerships.filter((p) => p.balls || p.runs).map((p, i) => {
              const top = Math.max(...inn.partnerships.map((x) => x.runs), 1)
              return (
                <li key={i}><span className="flex justify-between gap-2"><span className="min-w-0 truncate text-dim">{people.name(p.a)}{p.b ? ` & ${people.name(p.b)}` : ' (alone)'}</span><span className="num shrink-0 font-bold">{p.runs} ({p.balls})</span></span>
                  <span className="mt-0.5 block h-1.5 bg-raise"><span className="block h-full bg-gold" style={{ width: `${(p.runs / top) * 100}%` }} /></span></li>
              )
            })}
          </ul></div>
      )}
      <details className="border-t border-line px-3">
        <summary className="flex min-h-12 cursor-pointer items-center text-sm font-bold text-gold">Over by over</summary>
        <ol className="space-y-3 pb-3">
          {inn.overs.map((o) => (
            <li key={o.number}><p className="mb-1 flex justify-between text-sm"><span><b>Over {o.number}</b> <span className="text-dim">{o.bowlers.map(people.name).join(', ')}</span></span><span className="num font-bold">{o.runs} runs{o.wickets ? `, ${o.wickets} W` : ''}</span></p>
              <span className="flex flex-wrap gap-1">{o.balls.map((b) => <BallChip key={b.eventId} label={b.label} tone={b.tone} small />)}</span></li>
          ))}
        </ol>
      </details>
    </section>
  )
}

/** Runs per over for both sides. Team identity is also carried by the legend and by hatching, not colour alone. */
export function OversChart({ s }: { s: MatchState }) {
  const [on, setOn] = useState<string | null>(null)
  const inns = s.innings.filter((i) => !i.superOver)
  const overs = Math.max(...inns.map((i) => i.overs.length), 1)
  const max = Math.max(6, ...inns.flatMap((i) => i.overs.map((o) => o.runs)))
  const W = 640, H = 220, left = 30, bottom = 26, top = 12
  const slot = (W - left) / overs
  const bar = Math.min(24, (slot - 6) / 2)
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max)
  const ticks = [0, Math.round(max / 2), max]
  const fill = ['#c99a2e', '#8f97a3']
  const picked = inns.flatMap((i, k) => i.overs.map((o) => ({ key: `${k}-${o.number}`, text: `${s.setup.teams[i.batting].name}, over ${o.number}: ${o.runs} runs${o.wickets ? `, ${o.wickets} wicket${o.wickets > 1 ? 's' : ''}` : ''}` }))).find((x) => x.key === on)
  if (!inns.some((i) => i.overs.length)) return null
  return (
    <figure className="cut border border-line bg-pit p-3">
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1"><h3 className="title mr-auto text-2xl">Runs per over</h3>
        {inns.map((i, k) => <span key={k} className="flex items-center gap-1.5 text-sm font-semibold"><span className="size-3" style={{ background: fill[k] }} />{s.setup.teams[i.batting].name}</span>)}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Runs scored in each over. The same numbers are listed under Over by over.">
        {ticks.map((t) => <g key={t}><line x1={left} x2={W} y1={y(t)} y2={y(t)} stroke="#3d3119" /><text x={left - 6} y={y(t) + 5} textAnchor="end" fontSize="14" fill="#b9ae93">{t}</text></g>)}
        {Array.from({ length: overs }, (_, i) => (overs <= 12 || i % 2 === 0) && <text key={i} x={left + slot * (i + 0.5)} y={H - 6} textAnchor="middle" fontSize="14" fill="#b9ae93">{i + 1}</text>)}
        {inns.map((inn, k) => inn.overs.map((o) => {
          const x = left + slot * (o.number - 0.5) + (k === 0 ? -bar - 1 : 1)
          const key = `${k}-${o.number}`
          return (
            <g key={key} onPointerEnter={() => setOn(key)} onPointerLeave={() => setOn(null)} onClick={() => setOn(key)}>
              <rect x={x - 1} y={top} width={bar + 2} height={H - top - bottom} fill="transparent" />
              <rect x={x} y={y(o.runs)} width={bar} height={y(0) - y(o.runs)} rx="3" fill={fill[k]} opacity={on && on !== key ? 0.45 : 1} />
              {Array.from({ length: o.wickets }, (_, w) => <circle key={w} cx={x + bar / 2} cy={Math.max(6, y(o.runs) - 7 - w * 10)} r="4" fill="#ff3b3b" />)}
            </g>
          )
        }))}
      </svg>
      <p className="min-h-5 text-sm text-dim">{picked?.text ?? 'Red dots are wickets. Tap a bar for details.'}</p>
    </figure>
  )
}

export function Scorecard({ s, people, chart = true }: { s: MatchState; people: People; chart?: boolean }) {
  const list = useMemo(() => s.innings.map((i) => i.index), [s])
  return <div className="space-y-4">{list.map((i) => <InningsCard key={i} s={s} inn={s.innings[i]!} people={people} />)}{chart && <OversChart s={s} />}</div>
}
