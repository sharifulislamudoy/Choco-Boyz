import * as m from 'framer-motion/m'
import { ArrowDown, ArrowUp, Minus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Avatar, buttonClass, cx, Empty, Sheet, Tabs } from '../components/ui'
import { type Board, POINT_ROWS, type RankRow, rankings } from '../engine'
import { finishedIn, type Period, useMatches, usePlayers } from '../lib/data'

const METAL = ['gold-metal', 'silver-metal', 'bronze-metal']

function Move({ row }: { row: RankRow }) {
  if (row.move === null) return <span className="text-xs font-bold text-four">New</span>
  if (!row.move) return <Minus size={16} className="text-dim" role="img" aria-label="No change" />
  const up = row.move > 0
  const I = up ? ArrowUp : ArrowDown
  return <span className={cx('num inline-flex items-center text-sm font-bold', up ? 'text-good' : 'text-wicket')} aria-label={`${up ? 'Up' : 'Down'} ${Math.abs(row.move)}`}><I aria-hidden size={16} />{Math.abs(row.move)}</span>
}

export function HowPoints({ onClose }: { onClose: () => void }) {
  return <Sheet title="How points work" onClose={onClose}>
    <table className="w-full"><tbody className="divide-y divide-line">{POINT_ROWS.map(([a, b]) => <tr key={a}><td className="py-2.5">{a}</td><td className="num py-2.5 text-right font-bold text-gold">{b}</td></tr>)}</tbody></table>
    <p className="mt-4 text-sm text-dim">Ranked by total points. If level, points per match decides. Super Overs do not count.</p>
  </Sheet>
}

export function Rankings() {
  const { matches, loading } = useMatches()
  const people = usePlayers()
  const [board, setBoard] = useState<Board>('overall')
  const [period, setPeriod] = useState<Period>('year')
  const [help, setHelp] = useState(false)
  const [all, setAll] = useState(false)
  const rows = useMemo(() => rankings(finishedIn(matches, period), board), [matches, period, board])
  const any = matches.some((x) => x.status === 'finished')
  const podium = [rows[1], rows[0], rows[2]].filter((r): r is RankRow => !!r)
  const rest = rows.slice(3, all ? undefined : 10)
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h1 className="title text-5xl md:text-7xl">Rankings</h1><button type="button" onClick={() => setHelp(true)} className="min-h-12 font-bold text-gold underline underline-offset-4">How points work</button></div>
      {!loading && !any ? <Empty title="No rankings yet" action={<Link to="/start" className={buttonClass()}>Start Match</Link>}>Finish one match and the table fills itself.</Empty> : (
        <>
          <div className="mb-8 grid gap-2 md:grid-cols-[2fr_1fr]">
            <Tabs label="Ranking" value={board} onChange={setBoard} options={[['overall', 'Overall'], ['batting', 'Batting'], ['bowling', 'Bowling'], ['fielding', 'Fielding']]} />
            <Tabs label="Period" value={period} onChange={setPeriod} options={[['month', 'Month'], ['year', 'Year'], ['all', 'All time']]} />
          </div>
          {!rows.length && <p className="cut border border-line bg-pit p-8 text-center text-dim">No finished matches in this period.</p>}
          <ol className="mx-auto mb-4 grid max-w-3xl grid-cols-3 items-end gap-2 md:gap-4" aria-label="Top three">
            {podium.map((r) => (
              <m.li layout key={r.id} style={{ order: r.rank === 1 ? 2 : r.rank === 2 ? 1 : 3 }} initial={{ opacity: 0, y: 60 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ type: 'spring', stiffness: 150, damping: 18, delay: (3 - r.rank) * 0.1 }}>
                <Link to={`/players/${r.id}`} className="flex flex-col items-center text-center">
                  <Avatar player={people.byId.get(r.id)} size={r.rank === 1 ? 104 : 78} metal={METAL[r.rank - 1]} />
                  <span className="mt-2 w-full truncate font-bold">{people.name(r.id)}</span>
                  <span className="mb-1.5 flex h-6 items-center"><Move row={r} /></span>
                  <span className={cx('cut flex w-full flex-col items-center justify-start rounded-b-none border-x border-t border-line bg-gradient-to-b from-raise to-pit pt-3', r.rank === 1 ? 'h-40' : r.rank === 2 ? 'h-32' : 'h-28')}>
                    <span className={cx('hex title grid h-9 w-8 place-items-center text-xl text-black', METAL[r.rank - 1])}>{r.rank}</span>
                    <span className="title num mt-1.5 text-3xl text-bright md:text-4xl">{r.points}</span><span className="num text-xs text-dim">{r.perMatch.toFixed(1)} a match</span>
                  </span>
                </Link>
              </m.li>
            ))}
          </ol>
          {rest.length > 0 && <ol start={4} className="mx-auto max-w-3xl space-y-1.5">
            {rest.map((r) => (
              <m.li layout key={r.id}><Link to={`/players/${r.id}`} className="cut flex min-h-14 items-center gap-3 border border-line bg-pit px-3 hover:border-gold">
                <span className="title num w-7 text-center text-2xl text-dim">{r.rank}</span><Avatar player={people.byId.get(r.id)} size={36} />
                <span className="min-w-0 flex-1"><span className="block truncate font-bold">{people.name(r.id)}</span><span className="num block truncate text-xs text-dim">{r.perMatch.toFixed(1)}/match · {r.matches} played</span></span>
                <Move row={r} /><span className="title num w-14 text-right text-3xl text-gold">{r.points}</span></Link></m.li>
            ))}
          </ol>}
          {!all && rows.length > 10 && <div className="mt-4 text-center"><button type="button" onClick={() => setAll(true)} className={buttonClass('dark')}>Show all {rows.length}</button></div>}
        </>
      )}
      {help && <HowPoints onClose={() => setHelp(false)} />}
    </>
  )
}
