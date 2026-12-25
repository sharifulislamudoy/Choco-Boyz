import { Link, useNavigate, useParams } from 'react-router'
import { PlayerDetails } from '../components/PlayerDetails'
import { Page } from '../components/shell'
import { buttonClass, Empty } from '../components/ui'
import { usePlayers } from '../lib/data'

export default function PlayerPage() {
  const { id = '' } = useParams()
  const people = usePlayers()
  const nav = useNavigate()
  const p = people.byId.get(id)
  if (people.loading) return null
  if (!p || p.deleted) return <Page title="Player"><Empty title="Player not found" action={<Link to="/" className={buttonClass()}>Go home</Link>}>This player may have been removed.</Empty></Page>
  return <Page title={p.nickname || p.name} back="/players"><PlayerDetails key={id} player={p} onGone={() => nav('/players', { replace: true })} /></Page>
}
