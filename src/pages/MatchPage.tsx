import { Share2, Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ConflictSheet, Page } from '../components/shell'
import { Scorecard } from '../components/Scorecard'
import { Button, buttonClass, Confirm, Empty } from '../components/ui'
import { currentInnings, formatOvers, matchLines, rate } from '../engine'
import { deleteMatch, formatDate, stateOf, usePlayers } from '../lib/data'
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
  const [del, setDel] = useState(false)
  const [conflict, setConflict] = useState(false)
  useLivePoll(useMemo(() => (match ? [match] : []), [match]))
  if (match === undefined) return null
  if (!match || match.deleted) return <Page title="Scorecard" back="/history"><Empty title="Match not found" action={<Link to="/history" className={buttonClass()}>All matches</Link>}>It may have been deleted.</Empty></Page>
  const s = stateOf(match)
  const inn = currentInnings(s)
  const star = matchLines(s).find((l) => l.potm)
  const live = match.status === 'live'
  const mine = isScorer(match)
  const per = match.setup.rules.ballsPerOver
  const edit = async () => {
    if (!(await requireLogin())) return
    if (!mine) try { await takeOver(id) } catch { toast('Connect to the internet and try again', 'bad'); return }
    nav(`/score/${id}`)
  }
  return (
    <Page title={live ? 'Live score' : 'Scorecard'} back="/history">
      <div className="mx-auto max-w-3xl">
        <section className="cut mb-4 border border-gold bg-pit p-4 text-center" aria-live={live ? 'polite' : undefined}>
          <p className="text-sm text-dim">{formatDate(match.createdAt)} · {match.setup.rules.overs} overs{match.demo && ' · demo'}</p>
          {live && inn ? <>
            <p className="title num mt-1 text-7xl text-bright">{inn.runs}/{inn.wickets}</p>
            <p className="num font-semibold">{match.setup.teams[inn.batting].name} · {formatOvers(inn.legalBalls, per)} / {inn.oversLimit} overs</p>
            {inn.target !== null && !inn.closed && <p className="num mt-1 text-gold">Need {inn.target - inn.runs} off {inn.oversLimit * per - inn.legalBalls}, {rate(inn.target - inn.runs, inn.oversLimit * per - inn.legalBalls, per)} an over</p>}
          </> : <><p className="title mt-1 text-4xl text-bright [overflow-wrap:anywhere]">{s.result?.text}</p>
            {star && <p className="mt-2">Player of the Match: <Link className="font-bold text-gold underline underline-offset-4" to={`/players/${star.id}`}>{people.name(star.id)}</Link></p>}</>}
          <p className="mt-2 text-sm text-dim">{match.setup.teams[match.setup.toss.winner].name} won the toss and chose to {match.setup.toss.decision}.</p>
        </section>
        {match.conflict && <button type="button" onClick={() => setConflict(true)} className="cut mb-4 min-h-12 w-full border border-wicket bg-pit px-4 py-2 text-left font-bold">Two phones scored this match differently. Tap to choose.</button>}
        <div className="mb-4 flex flex-wrap gap-2">
          <Button className="flex-1" onClick={() => void edit()}>{live ? (mine ? 'Continue scoring' : 'Take over scoring') : 'Edit match'}</Button>
          {!live && <Button tone="dark" onClick={() => void shareScorecard(match, s, people.name)}><Share2 aria-hidden size={18} />Share</Button>}
          <Button tone="ghost" className="px-4" aria-label="Delete match" onClick={async () => { if (await requireLogin()) setDel(true) }}><Trash2 aria-hidden size={20} /></Button>
        </div>
        <Scorecard s={s} people={people} />
      </div>
      {conflict && <ConflictSheet match={match} onClose={() => setConflict(false)} />}
      {del && <Confirm title="Delete match?" text="The match and its scorecard go away for everyone, and the rankings are worked out again without it." action="Delete" onClose={() => setDel(false)} onConfirm={async () => { await deleteMatch(id); toast('Match deleted'); nav('/history', { replace: true }) }} />}
    </Page>
  )
}
