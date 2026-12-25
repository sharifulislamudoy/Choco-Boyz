import { Link } from 'react-router'
import { formatOvers } from '../engine'
import { formatDate, stateOf, type usePlayers } from '../lib/data'
import type { Match } from '../lib/db'
import { matchLines } from '../engine'

export function MatchCard({ match, people, room }: { /** Keeps the bottom right corner free for a button */ room?: boolean; match: Match; people: Pick<ReturnType<typeof usePlayers>, 'name'> }) {
  const s = stateOf(match)
  const star = matchLines(s).find((l) => l.potm)
  const live = match.status === 'live'
  return (
    <Link to={`/match/${match.id}`} className="cut block h-full border border-line bg-pit p-4 transition-colors hover:border-gold">
      <p className="mb-3 flex justify-between text-sm text-dim"><span>{formatDate(match.createdAt)}{match.demo && ' · demo'}</span>{live ? <b className="text-wicket">Live</b> : <span>{match.setup.rules.overs} over{match.setup.rules.overs > 1 && 's'}</span>}</p>
      {match.setup.teams.map((t, side) => {
        const inn = s.innings.find((i) => i.batting === side && !i.superOver)
        const won = s.result?.winner === side
        return (
          <p key={side} className="flex items-center gap-2.5 py-1">
            <span className="hex h-5 w-4.5 shrink-0" style={{ background: t.color }} aria-hidden />
            <span className={`title min-w-0 flex-1 truncate text-2xl ${won ? 'text-cream' : 'text-dim'}`}>{t.name}</span>
            <span className={`title num text-2xl ${won ? 'text-bright' : 'text-dim'}`}>{inn ? `${inn.runs}/${inn.wickets}` : '–'}</span>
            <span className="num w-10 text-right text-xs text-dim">{inn ? `(${formatOvers(inn.legalBalls, match.setup.rules.ballsPerOver)})` : ''}</span>
          </p>
        )
      })}
      <p className={`mt-3 border-t border-line pt-3 font-semibold text-gold ${room ? 'pr-9' : ''}`}>{s.result?.text ?? 'In progress'}</p>
      {star && <p className={`text-sm text-dim ${room ? 'pr-9' : ''}`}>Player of the Match: {people.name(star.id)}</p>}
    </Link>
  )
}
