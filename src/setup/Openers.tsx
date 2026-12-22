import { useState } from 'react'
import { type MatchSetup, other, type PlayerId, type Side } from '../engine'
import { Avatar, Button, cx } from '../components/ui'
import type { usePlayers } from '../lib/data'

type Names = Pick<ReturnType<typeof usePlayers>, 'byId' | 'name'>

export function PickButton({ id, people, selected, tag, disabled, reason, onClick }: {
  id: PlayerId; people: Names; selected?: boolean; tag?: string; disabled?: boolean; reason?: string | null; onClick: () => void
}) {
  return (
    <button type="button" disabled={disabled} aria-pressed={selected} onClick={onClick}
      className={cx('cut flex min-h-14 w-full min-w-0 items-center gap-2.5 border px-2.5 py-1.5 text-left',
        selected ? 'border-bright bg-raise' : 'border-line bg-black', disabled && 'opacity-60')}>
      <Avatar player={people.byId.get(id)} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{people.name(id)}</span>
        {(reason || tag) && <span className={cx('block truncate text-xs font-semibold', reason ? 'text-amber' : 'text-gold')}>{reason || tag}</span>}
      </span>
    </button>
  )
}

/** Two batters, then a bowler. Used for the first innings, the chase and Super Overs. */
export function Openers({ setup, batting, people, onStart, label = 'Start innings' }: {
  setup: MatchSetup; batting: Side; people: Names; label?: string
  onStart: (o: { striker: PlayerId; nonStriker: PlayerId; bowler: PlayerId }) => void
}) {
  const [bat, setBat] = useState<PlayerId[]>([])
  const [bowler, setBowler] = useState<PlayerId | null>(null)
  const pick = (id: PlayerId) => {
    setBat((b) => (b.includes(id) ? b.filter((x) => x !== id) : b.length < 2 ? [...b, id] : [b[0]!, id]))
    if (id === bowler) setBowler(null)
  }
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section aria-label="Batters">
        <h3 className="title text-2xl">Opening batters</h3>
        <p className="mb-3 text-sm text-dim">{setup.teams[batting].name}. The first one you pick faces the first ball.</p>
        <div className="grid grid-cols-2 gap-2">
          {setup.teams[batting].players.map((id) => (
            <PickButton key={id} id={id} people={people} selected={bat.includes(id)} tag={bat[0] === id ? 'On strike' : bat[1] === id ? 'Other end' : undefined} onClick={() => pick(id)} />
          ))}
        </div>
      </section>
      <section aria-label="Bowler">
        <h3 className="title text-2xl">Opening bowler</h3>
        <p className="mb-3 text-sm text-dim">{setup.teams[other(batting)].name}</p>
        <div className="grid grid-cols-2 gap-2">
          {setup.teams[other(batting)].players.map((id) => (
            <PickButton key={id} id={id} people={people} selected={bowler === id} disabled={bat.includes(id)} reason={bat.includes(id) ? 'Batting now' : null} tag={bowler === id ? 'Bowling' : undefined} onClick={() => setBowler(id)} />
          ))}
        </div>
      </section>
      <Button className="w-full md:col-span-2" disabled={bat.length < 2 || !bowler} onClick={() => onStart({ striker: bat[0]!, nonStriker: bat[1]!, bowler: bowler! })}>{label}</Button>
    </div>
  )
}
