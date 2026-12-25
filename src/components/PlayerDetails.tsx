import { Archive, ChartNoAxesColumn, Pencil, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { applyFix, careers, emptyCareer, formatOvers, rankings, rate, strikeRate } from '../engine'
import { finishedIn, updatePlayer, useMatches } from '../lib/data'
import type { Player } from '../lib/db'
import { requireLogin, toast } from '../lib/session'
import { PlayerForm } from './PlayerForm'
import { StatsForm } from './StatsForm'
import { Avatar, Button, Confirm, Empty } from './ui'

/** Everything about one player, on the player's own page and in the squad's pop-up. */
export function PlayerDetails({ player: p, onGone }: { player: Player; onGone: () => void }) {
  const id = p.id
  const { matches } = useMatches()
  const [edit, setEdit] = useState(false)
  const [fix, setFix] = useState(false)
  const [ask, setAsk] = useState<'archive' | 'delete' | null>(null)
  const done = useMemo(() => finishedIn(matches, 'all'), [matches])
  const played = useMemo(() => careers(done).get(id), [done, id])
  const c = played || p.stats ? applyFix(played ?? emptyCareer(id), p.stats) : undefined
  const rank = useMemo(() => rankings(done, 'overall').find((r) => r.id === id), [done, id])
  const used = matches.some((m) => m.setup.teams.some((t) => t.players.includes(id)))
  const outs = c ? c.innings - c.notOuts : 0
  const groups: [string, [string, string | number][]][] = !c ? [] : [
    ['Batting', [['Innings', c.innings], ['Runs', c.runs], ['Balls faced', c.balls], ['Highest', c.highest ? `${c.highest.runs}${c.highest.out ? '' : '*'}` : '–'], ['Average', outs > 0 ? (c.runs / outs).toFixed(1) : '–'], ['Strike rate', strikeRate(c.runs, c.balls)], ['Not outs', c.notOuts], ['4s', c.fours], ['6s', c.sixes], ['30s', c.thirties], ['50s', c.fifties], ['100s', c.hundreds], ['Ducks', c.ducks]]],
    ['Bowling', [['Overs', formatOvers(c.ballsBowled, 6)], ['Wickets', c.wickets], ['Best', c.best ? `${c.best.wickets}/${c.best.runs}` : '–'], ['Economy', rate(c.conceded, c.ballsBowled, 6)], ['Average', c.wickets ? (c.conceded / c.wickets).toFixed(1) : '–'], ['Maidens', c.maidens], ['Hat-tricks', c.hatTricks]]],
    ['Fielding', [['Catches', c.catches], ['Stumpings', c.stumpings], ['Run outs', c.runOuts]]],
  ]
  const form = c?.form.slice(-8) ?? []
  const top = Math.max(1, ...form.map((f) => f.points))
  return (
    <>
      <div className="mx-auto max-w-3xl">
        <section className="mb-6 flex items-center gap-5">
          <Avatar player={p} size={124} />
          <div className="min-w-0"><p className="title text-4xl [overflow-wrap:anywhere] md:text-5xl">{p.name}</p>
            {p.nickname && p.nickname !== p.name && <p className="font-semibold text-gold">“{p.nickname}”</p>}<p className="mt-1 text-dim">{p.jersey && `#${p.jersey} · `}{p.role}</p><p className="text-sm text-dim">Bats {p.batting.toLowerCase()} · {p.bowling}</p>{p.archived && <p className="font-bold text-amber">Archived</p>}</div>
        </section>
        {c ? <>
          <dl className="mb-6 grid grid-cols-4 gap-2">{([['Rank', rank ? `#${rank.rank}` : '–'], ['Points', c.points.overall], ['Matches', c.matches], ['Best player', c.potm]] as const).map(([t, v]) => <div key={t} className="cut flex flex-col-reverse justify-end border border-line bg-pit p-2 text-center"><dt className="text-xs text-dim">{t}</dt><dd className="title num text-3xl text-bright md:text-4xl">{v}</dd></div>)}</dl>
          {form.length > 0 && <section className="mb-6"><h3 className="title mb-1 text-2xl text-gold">Recent form</h3><p className="mb-2 text-sm text-dim">Points in the last {form.length === 1 ? 'match' : `${form.length} matches`}, newest on the right</p>
            <ol className="flex h-32 items-end gap-2">{form.map((f) => <li key={f.matchId} className="flex h-full min-w-0 max-w-20 flex-1 flex-col justify-end"><Link to={`/match/${f.matchId}`} aria-label={`${f.points} points, ${f.runs} runs, ${f.wickets} wickets`} className="flex h-full flex-col justify-end text-center"><span className="num text-sm font-bold">{f.points}</span><span className="gold-metal block w-full rounded-t-sm" style={{ height: `${Math.max(3, (Math.max(0, f.points) / top) * 78)}%` }} /></Link></li>)}</ol></section>}
          {groups.map(([title, rows]) => (
            <section key={title} className="mb-6"><h3 className="title mb-2 text-2xl text-gold">{title}</h3>
              <dl className="grid grid-cols-3 border-l border-t border-line sm:grid-cols-4">{rows.map(([t, v]) => <div key={t} className="flex flex-col-reverse border-b border-r border-line bg-pit p-2.5"><dt className="text-xs text-dim">{t}</dt><dd className="title num text-2xl">{v}</dd></div>)}</dl></section>
          ))}
        </> : <Empty title="No matches yet">Stats appear after {p.nickname || p.name} finishes a match.</Empty>}
        {p.stats && <p className="text-sm text-dim">Some of these figures were corrected by hand.</p>}
        <div className="mt-6 grid grid-cols-2 gap-2">
          <Button tone="dark" onClick={async () => { if (await requireLogin()) setEdit(true) }}><Pencil aria-hidden size={18} />Edit player</Button>
          <Button tone="dark" onClick={async () => { if (await requireLogin()) setFix(true) }}><ChartNoAxesColumn aria-hidden size={18} />Edit stats</Button>
          {p.archived ? <Button tone="ghost" className="col-span-2" onClick={async () => { if (await requireLogin()) await updatePlayer(id, { archived: false }) }}>Bring back</Button>
            : used ? <Button tone="ghost" className="col-span-2" onClick={async () => { if (await requireLogin()) setAsk('archive') }}><Archive aria-hidden size={18} />Archive</Button>
            : <Button tone="ghost" className="col-span-2" onClick={async () => { if (await requireLogin()) setAsk('delete') }}><Trash2 aria-hidden size={18} />Delete</Button>}
        </div>
      </div>
      {fix && <StatsForm player={p} matches={played ?? emptyCareer(id)} onClose={() => setFix(false)} />}
      {edit && <PlayerForm player={p} onClose={() => setEdit(false)} />}
      {ask === 'archive' && <Confirm danger={false} title="Archive player?" text={`${p.name} will be hidden from the squad and from new matches. Old scorecards and stats stay.`} action="Archive" onClose={() => setAsk(null)} onConfirm={async () => { await updatePlayer(id, { archived: true }); toast('Player archived') }} />}
      {ask === 'delete' && <Confirm title="Delete player?" text={`${p.name} has not played yet, so nothing else is affected.`} action="Delete" onClose={() => setAsk(null)} onConfirm={async () => { await updatePlayer(id, { deleted: true }); onGone() }} />}
    </>
  )
}
