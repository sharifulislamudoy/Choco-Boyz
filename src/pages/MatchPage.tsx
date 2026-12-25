import { Share2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { AsideNotice, Page } from '../components/shell'
import { DeleteMatch } from '../components/DeleteMatch'
import { Awards } from '../components/Awards'
import { MatchDetails } from '../components/MatchDetails'
import { LiveStage } from '../live/LiveStage'
import { Button, buttonClass, Empty } from '../components/ui'
import { currentInnings, formatOvers, rate } from '../engine'
import { formatDate, stateOf, usePlayers } from '../lib/data'
import { db } from '../lib/db'
import { isScorer } from '../lib/matchStore'
import { requireLogin, toast } from '../lib/session'
import { shareScorecard } from '../lib/share'
import { takeOver } from '../lib/sync'
import { useLivePoll } from '../lib/useLive'

export default function MatchPage() {
  const { id = '' } = useParams()
  const match = useLiveQuery(async () => (await db.matches.get(id)) ?? null, [id])
  const people = usePlayers()
  const nav = useNavigate()
  useLivePoll(useMemo(() => (match ? [match] : []), [match]))
  if (match === undefined) return null
  if (!match || match.deleted) return <Page title="Scorecard" back="/history"><Empty title="Match not found" action={<Link to="/history" className={buttonClass()}>All matches</Link>}>It may have been deleted.</Empty></Page>
  const s = stateOf(match)
  const inn = currentInnings(s)
  const live = match.status === 'live'
  const mine = isScorer(match)
  const per = match.setup.rules.ballsPerOver
  const edit = async () => {
    if (!(await requireLogin())) return
    if (!mine) try { await takeOver(id) } catch { toast('Connect to the internet and try again', 'bad'); return }
    nav(`/score/${id}`, live ? undefined : { state: { edit: true } })
  }
  return (
    <Page title={live ? 'Live score' : 'Scorecard'} back="/history">
      <div className="mx-auto max-w-3xl">
        <LiveStage key={match.id} match={match} s={s} name={people.name} className="mb-4" />
        <section className="cut mb-4 border border-gold bg-pit p-4 text-center" aria-live={live ? 'polite' : undefined}>
          <p className="text-sm text-dim">{formatDate(match.createdAt)} · {match.setup.rules.overs} over{match.setup.rules.overs > 1 && 's'}{match.demo && ' · demo'}</p>
          {live && inn ? <>
            <p className="title num mb-2 mt-1 text-7xl text-bright">{inn.runs}/{inn.wickets}</p>
            <p className="num font-semibold">{match.setup.teams[inn.batting].name} · {formatOvers(inn.legalBalls, per)} / {inn.oversLimit} overs</p>
            {inn.target !== null && !inn.closed && <p className="num mt-1 text-gold">Need {inn.target - inn.runs} off {inn.oversLimit * per - inn.legalBalls}, {rate(inn.target - inn.runs, inn.oversLimit * per - inn.legalBalls, per)} an over</p>}
          </> : <p className="title mt-1 text-4xl text-bright [overflow-wrap:anywhere]">{s.result?.text ?? 'Innings break'}</p>}
          <p className="mt-2 text-sm text-dim">{match.setup.teams[match.setup.toss.winner].name} won the toss and chose to {match.setup.toss.decision}.</p>
        </section>
        <AsideNotice match={match} />
        <Awards s={s} people={people} className="mb-4" />
        <div className="mb-4 flex flex-wrap gap-2">
          <Button className="flex-1" onClick={() => void edit()}>{live ? (mine ? 'Continue scoring' : 'Take over scoring') : 'Edit match'}</Button>
          {!live && <Button tone="dark" onClick={() => void shareScorecard(match, s, people.name)}><Share2 aria-hidden size={18} />Share</Button>}
        </div>
        <MatchDetails s={s} events={match.events} people={people} live={live} />
        <DeleteMatch match={match} className="mt-6 w-full" onDeleted={() => nav('/history', { replace: true })} />
      </div>
    </Page>
  )
}
