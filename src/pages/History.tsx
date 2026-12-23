import { useState } from 'react'
import { Link } from 'react-router'
import { DeleteMatch } from '../components/DeleteMatch'
import { MatchCard } from '../components/MatchCard'
import { Page } from '../components/shell'
import { Button, buttonClass, Empty } from '../components/ui'
import { useMatches, usePlayers } from '../lib/data'
import { useSession } from '../lib/session'

export default function History() {
  const { matches, loading } = useMatches()
  const people = usePlayers()
  const canEdit = useSession((x) => x.mode === 'local' || x.loggedIn)
  const [player, setPlayer] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const start = from ? new Date(`${from}T00:00`).getTime() : 0
  const end = to ? new Date(`${to}T23:59:59`).getTime() : Infinity
  const shown = matches.filter((m) => m.createdAt >= start && m.createdAt <= end && (!player || m.setup.teams.some((t) => t.players.includes(player))))
  const filtered = !!(player || from || to)
  return (
    <Page title="All matches">
      {matches.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end">
          <label className="col-span-2 md:col-span-1"><span className="mb-1 block text-sm font-semibold text-dim">Player</span><select className="field" value={player} onChange={(e) => setPlayer(e.target.value)}><option value="">Everyone</option>{people.all.filter((p) => !p.deleted).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label className="min-w-0"><span className="mb-1 block text-sm font-semibold text-dim">From</span><input type="date" className="field min-w-0" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="min-w-0"><span className="mb-1 block text-sm font-semibold text-dim">To</span><input type="date" className="field min-w-0" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
          {filtered && <Button tone="ghost" className="col-span-2 md:col-span-1" onClick={() => { setPlayer(''); setFrom(''); setTo('') }}>Clear</Button>}
        </div>
      )}
      {!loading && !matches.length && <Empty title="No matches yet" action={<Link to="/start" className={buttonClass()}>Start Match</Link>}>Every match you score is kept here.</Empty>}
      {matches.length > 0 && !shown.length && <p className="py-10 text-center text-dim">No matches fit these filters.</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{shown.map((m) => <li key={m.id} className="relative min-w-0"><MatchCard match={m} people={people} room={canEdit} />{canEdit && <DeleteMatch small match={m} className="absolute bottom-1.5 right-1.5" />}</li>)}</ul>
    </Page>
  )
}
