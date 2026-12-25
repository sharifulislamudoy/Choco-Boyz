import { useState } from 'react'
import { applyFix, type Career, type Count, COUNTS, type Figures, formatOvers, makeFix } from '../engine'
import { updatePlayer } from '../lib/data'
import type { Player } from '../lib/db'
import { requireLogin, toast } from '../lib/session'
import { Button, Sheet, Toggle } from './ui'

const GROUPS: [string, [Count, string][]][] = [
  ['Batting', [['innings', 'Innings'], ['runs', 'Runs'], ['balls', 'Balls faced'], ['notOuts', 'Not outs'], ['fours', '4s'], ['sixes', '6s'], ['thirties', '30s'], ['fifties', '50s'], ['hundreds', '100s'], ['ducks', 'Ducks']]],
  ['Bowling', [['wickets', 'Wickets'], ['ballsBowled', 'Balls bowled'], ['conceded', 'Runs given'], ['maidens', 'Maidens'], ['hatTricks', 'Hat-tricks']]],
  ['Fielding and more', [['catches', 'Catches'], ['stumpings', 'Stumpings'], ['runOuts', 'Run outs'], ['matches', 'Matches'], ['potm', 'Best player']]],
]
type Text = Record<Count | 'highest' | 'bestWickets' | 'bestRuns', string>

/** Puts a player's career figures right by hand. `matches` are the figures as the scorecards give them. */
export function StatsForm({ player, matches, onClose }: { player: Player; matches: Career; onClose: () => void }) {
  // Kept from the moment of opening, so that a ball arriving meanwhile is not taken for a correction.
  const [base] = useState(matches)
  const [now] = useState(() => applyFix(matches, player.stats))
  const [f, setF] = useState<Text>(() => ({
    ...(Object.fromEntries(COUNTS.map((k) => [k, String(now[k])])) as Record<Count, string>),
    highest: String(now.highest?.runs ?? ''), bestWickets: String(now.best?.wickets ?? ''), bestRuns: String(now.best?.runs ?? ''),
  }))
  const [notOut, setNotOut] = useState(now.highest ? !now.highest.out : false)
  const n = (k: keyof Text) => Number(f[k] || 0)
  const field = (k: keyof Text, label: string) => (
    <label key={k} className="min-w-0"><span className="mb-1 block text-sm font-semibold">{label}</span>
      <input className="field num" inputMode="numeric" maxLength={6} autoComplete="off" value={f[k]} onFocus={(e) => e.target.select()} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.value.replace(/\D/g, '') }))} /></label>
  )
  const odd = [
    n('notOuts') > n('innings') && 'There are more not outs than innings.',
    n('fours') * 4 + n('sixes') * 6 > n('runs') && 'The 4s and 6s alone are more than the runs.',
    n('highest') > n('runs') && 'The highest score is more than all the runs.',
    n('bestWickets') > n('wickets') && 'The best bowling has more wickets than the total.',
  ].filter((x): x is string => !!x)
  const save = async (stats: Player['stats'], text: string) => {
    if (!(await requireLogin())) return
    await updatePlayer(player.id, { stats })
    toast(text, 'good')
    onClose()
  }
  return (
    <Sheet title="Edit stats" onClose={onClose}>
      <form className="space-y-6" onSubmit={(e) => {
        e.preventDefault()
        const want = Object.fromEntries(COUNTS.map((k) => [k, n(k)])) as Record<Count, number>
        const figures: Figures = {
          ...want,
          highest: f.highest === '' ? base.highest : { runs: n('highest'), out: !notOut },
          best: f.bestWickets === '' && f.bestRuns === '' ? base.best : { wickets: n('bestWickets'), runs: n('bestRuns') },
        }
        void save(makeFix(base, figures), 'Stats updated')
      }}>
        <p className="text-sm text-dim">Later matches are added on top. Scorecards and ranking points stay as they are: if one match was scored wrong, correct it in that match.</p>
        {GROUPS.map(([title, rows]) => (
          <fieldset key={title}><legend className="title mb-2 text-2xl text-gold">{title}</legend>
            <div className="grid grid-cols-3 items-end gap-3">{rows.map(([k, label]) => field(k, label))}
              {title === 'Batting' && field('highest', 'Highest')}
              {title === 'Bowling' && <>{field('bestWickets', 'Best: wickets')}{field('bestRuns', 'Best: runs')}</>}
            </div>
            {title === 'Batting' && f.highest !== '' && <Toggle label="Highest score was not out" checked={notOut} onChange={setNotOut} />}
            {title === 'Bowling' && <p className="num mt-2 text-sm text-dim">{n('ballsBowled')} balls = {formatOvers(n('ballsBowled'), 6)} overs</p>}
          </fieldset>
        ))}
        {odd.length > 0 && <ul role="alert" className="space-y-1 text-sm font-semibold text-amber">{odd.map((t) => <li key={t}>{t}</li>)}</ul>}
        <div className="space-y-2">
          <Button type="submit" className="w-full">Save stats</Button>
          {player.stats && <Button tone="ghost" className="w-full" onClick={() => void save(null, 'Back to the match figures')}>Undo all corrections</Button>}
        </div>
      </form>
    </Sheet>
  )
}
