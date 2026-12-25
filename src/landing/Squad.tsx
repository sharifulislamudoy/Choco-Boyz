import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { PlayerDetails } from '../components/PlayerDetails'
import { PlayerForm } from '../components/PlayerForm'
import { Avatar, Button, Empty, Sheet } from '../components/ui'
import { usePlayers } from '../lib/data'
import type { Player } from '../lib/db'
import { requireLogin } from '../lib/session'

export function Squad() {
  const people = usePlayers()
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const shown = people.active.find((p) => p.id === open)
  const add = async () => { if (await requireLogin()) setAdding(true) }
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h1 className="title text-5xl md:text-7xl">The squad</h1><Button tone="dark" onClick={() => void add()}><Plus aria-hidden size={20} />New Player</Button></div>
      {!people.loading && !people.active.length && <Empty title="Empty dressing room">Add the boys one by one, or all together from an Excel file.</Empty>}
      <ul id="squad" className="grid grid-cols-3 gap-2 md:grid-cols-4 md:gap-4 lg:grid-cols-6">
        {people.active.map((p) => <li key={p.id} className="min-w-0"><PlayerCard p={p} onOpen={() => setOpen(p.id)} /></li>)}
      </ul>
      {shown && <Sheet title="Player" wide onClose={() => setOpen(null)}><PlayerDetails player={shown} onGone={() => setOpen(null)} /></Sheet>}
      {adding && <PlayerForm onClose={() => setAdding(false)} />}
    </>
  )
}

/** A real link, so that it can be shared or opened in a new tab. A plain tap opens the pop-up. */
function PlayerCard({ p, onOpen }: { p: Player; onOpen: () => void }) {
  return (
    <Link to={`/players/${p.id}`} aria-haspopup="dialog" onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); onOpen() }}
      className="cut flex h-full flex-col items-center border border-line bg-panel px-2 py-3 text-center hover:border-gold">
      <Avatar player={p} size={76} />
      <h2 className="title mt-2 line-clamp-2 w-full py-0.5 text-xl [overflow-wrap:anywhere] md:text-2xl">{p.name}</h2>
      {p.jersey && <p className="num font-bold text-gold" aria-label={`Jersey ${p.jersey}`}>#{p.jersey}</p>}
    </Link>
  )
}
