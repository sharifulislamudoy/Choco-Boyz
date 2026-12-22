import { Archive, Pencil, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PlayerForm } from '../components/PlayerForm'
import { Page } from '../components/shell'
import { Avatar, Button, buttonClass, Confirm, Empty } from '../components/ui'
import { careers, formatOvers, rankings, rate, strikeRate } from '../engine'
import { finishedIn, updatePlayer, useMatches, usePlayers } from '../lib/data'
import { requireLogin, toast } from '../lib/session'

export default function PlayerPage() {
  const { id = '' } = useParams()
  const people = usePlayers()
  const { matches } = useMatches()
  const nav = useNavigate()
  const [edit, setEdit] = useState(false)
  const [ask, setAsk] = useState<'archive' | 'delete' | null>(null)
  const done = useMemo(() => finishedIn(matches, 'all'), [matches])
  const c = useMemo(() => careers(done).get(id), [done, id])
  const rank = useMemo(() => rankings(done, 'overall').find((r) => r.id === id), [done, id])
  const p = people.byId.get(id)
  if (people.loading) return null
  if (!p || p.deleted) return <Page title="Player"><Empty title="Player not found" action={<Link to="/" className={buttonClass()}>Go home</Link>}>This player may have been removed.</Empty></Page>
  const used = matches.some((m) => m.setup.teams.some((t) => t.players.includes(id)))
  const outs = c ? c.innings - c.notOuts : 0
  const groups: [string, [string, string | number][]][] = !c ? [] : [
    ['Batting', [['Innings', c.innings], ['Runs', c.runs], ['Highest', c.highest ? `${c.highest.runs}${c.highest.out ? '' : '*'}` : '–'], ['Average', outs > 0 ? (c.runs / outs).toFixed(1) : '–'], ['Strike rate', strikeRate(c.runs, c.balls)], ['4s', c.fours], ['6s', c.sixes], ['30s', c.thirties], ['50s', c.fifties], ['100s', c.hundreds], ['Ducks', c.ducks]]],
    ['Bowling', [['Overs', formatOvers(c.ballsBowled, 6)], ['Wickets', c.wickets], ['Best', c.best ? `${c.best.wickets}/${c.best.runs}` : '–'], ['Economy', rate(c.conceded, c.ballsBowled, 6)], ['Average', c.wickets ? (c.conceded / c.wickets).toFixed(1) : '–'], ['Maidens', c.maidens], ['Hat-tricks', c.hatTricks]]],
    ['Fielding', [['Catches', c.catches], ['Stumpings', c.stumpings], ['Run outs', c.runOuts]]],
  ]
  const form = c?.form.slice(-8) ?? []
  const top = Math.max(1, ...form.map((f) => f.points))
  return (
    <Page title={p.nickname || p.name} back="/#squad">
      <div className="mx-auto max-w-3xl">
        <section className="mb-6 flex items-center gap-5">
          <Avatar player={p} size={124} />
          <div className="min-w-0"><h2 className="title text-4xl [overflow-wrap:anywhere] md:text-5xl">{p.name}</h2>
            <p className="mt-1 text-dim">{p.jersey && `#${p.jersey} · `}{p.role}</p><p className="text-sm text-dim">Bats {p.batting.toLowerCase()} · {p.bowling}</p>{p.archived && <p className="font-bold text-amber">Archived</p>}</div>
        </section>
        {c ? <>
          <dl className="mb-6 grid grid-cols-4 gap-2">{([['Rank', rank ? `#${rank.rank}` : '–'], ['Points', c.points.overall], ['Matches', c.matches], ['Best player', c.potm]] as const).map(([t, v]) => <div key={t} className="cut flex flex-col-reverse justify-end border border-line bg-pit p-2 text-center"><dt className="text-xs text-dim">{t}</dt><dd className="title num text-3xl text-bright md:text-4xl">{v}</dd></div>)}</dl>
          <section className="mb-6"><h3 className="title mb-1 text-2xl text-gold">Recent form</h3><p className="mb-2 text-sm text-dim">Points in the last {form.length === 1 ? 'match' : `${form.length} matches`}, newest on the right</p>
            <ol className="flex h-32 items-end gap-2">{form.map((f) => <li key={f.matchId} className="flex h-full min-w-0 max-w-20 flex-1 flex-col justify-end"><Link to={`/match/${f.matchId}`} aria-label={`${f.points} points, ${f.runs} runs, ${f.wickets} wickets`} className="flex h-full flex-col justify-end text-center"><span className="num text-sm font-bold">{f.points}</span><span className="gold-metal block w-full rounded-t-sm" style={{ height: `${Math.max(3, (Math.max(0, f.points) / top) * 78)}%` }} /></Link></li>)}</ol></section>
          {groups.map(([title, rows]) => (
            <section key={title} className="mb-6"><h3 className="title mb-2 text-2xl text-gold">{title}</h3>
              <dl className="grid grid-cols-3 border-l border-t border-line sm:grid-cols-4">{rows.map(([t, v]) => <div key={t} className="flex flex-col-reverse border-b border-r border-line bg-pit p-2.5"><dt className="text-xs text-dim">{t}</dt><dd className="title num text-2xl">{v}</dd></div>)}</dl></section>
          ))}
        </> : <Empty title="No matches yet">Stats appear after {p.nickname || p.name} finishes a match.</Empty>}
        <div className="mt-6 grid grid-cols-2 gap-2">
          <Button tone="dark" onClick={async () => { if (await requireLogin()) setEdit(true) }}><Pencil aria-hidden size={18} />Edit</Button>
          {p.archived ? <Button tone="ghost" onClick={async () => { if (await requireLogin()) await updatePlayer(id, { archived: false }) }}>Bring back</Button>
            : used ? <Button tone="ghost" onClick={async () => { if (await requireLogin()) setAsk('archive') }}><Archive aria-hidden size={18} />Archive</Button>
            : <Button tone="ghost" onClick={async () => { if (await requireLogin()) setAsk('delete') }}><Trash2 aria-hidden size={18} />Delete</Button>}
        </div>
      </div>
      {edit && <PlayerForm player={p} onClose={() => setEdit(false)} />}
      {ask === 'archive' && <Confirm danger={false} title="Archive player?" text={`${p.name} will be hidden from the squad and from new matches. Old scorecards and stats stay.`} action="Archive" onClose={() => setAsk(null)} onConfirm={async () => { await updatePlayer(id, { archived: true }); toast('Player archived') }} />}
      {ask === 'delete' && <Confirm title="Delete player?" text={`${p.name} has not played yet, so nothing else is affected.`} action="Delete" onClose={() => setAsk(null)} onConfirm={async () => { await updatePlayer(id, { deleted: true }); nav('/#squad', { replace: true }) }} />}
    </Page>
  )
}
