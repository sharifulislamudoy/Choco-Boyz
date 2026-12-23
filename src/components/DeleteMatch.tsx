import { Trash2 } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { deleteMatch } from '../lib/data'
import { db, type Match } from '../lib/db'
import { requireLogin, toast } from '../lib/session'
import { Button, Confirm, cx } from './ui'

/** Asks first, then removes the match with everything that belongs to it. */
export function DeleteMatch({ match, small, className, onDeleted }: { match: Match; small?: boolean; className?: string; onDeleted?: () => void }) {
  const [ask, setAsk] = useState(false)
  const photos = useLiveQuery(async () => (await db.moments.toArray()).filter((m) => m.matchId === match.id && !m.deleted).length, [match.id]) ?? 0
  const names = match.setup.teams.map((t) => t.name).join(' v ')
  const open = async () => { if (await requireLogin()) setAsk(true) }
  return (<>
    {small
      ? <button type="button" aria-label={`Delete ${names}`} onClick={() => void open()} className={cx('grid size-12 place-items-center text-dim hover:text-wicket', className)}><Trash2 aria-hidden size={18} /></button>
      : <Button tone="ghost" className={className} onClick={() => void open()}><Trash2 aria-hidden size={18} />Delete match</Button>}
    {ask && <Confirm title="Delete match?" action="Delete" onClose={() => setAsk(false)}
      text={`${match.status === 'live' ? 'This match is still being played. ' : ''}${names}: the scorecard, every ball${photos ? `, ${photos === 1 ? '1 photo' : `${photos} photos`} with all likes` : ''}, and the runs, wickets and ranking points from it are removed for everyone. This cannot be undone.`}
      onConfirm={() => { void deleteMatch(match.id).then(() => { toast('Match deleted'); onDeleted?.() }, () => toast('The match could not be deleted', 'bad')) }} />}
  </>)
}
