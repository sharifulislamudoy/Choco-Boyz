import {
  DndContext, type DragEndEvent, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
} from '@dnd-kit/core'
import * as m from 'framer-motion/m'
import { Crown, Scale, Shuffle, Users } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Avatar, Button, cx, Sheet } from '../components/ui'
import { careers, type Side } from '../engine'
import { finishedIn, useMatches, usePlayers } from '../lib/data'
import { db } from '../lib/db'
import { useLiveQuery } from 'dexie-react-hooks'
import { useDraft } from './draft'

const COLORS = ['#F5C542', '#E8E8E8', '#FF3B3B', '#2ED3FF', '#2EE676', '#B26BFF', '#FF9F0A', '#FF7AC6']

function Card({ id, small, picked, captain, onTap }: { id: string; small?: boolean; picked?: boolean; captain?: boolean; onTap: () => void }) {
  const { byId, name } = usePlayers()
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id })
  return (
    <m.button layout="position" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 26 }}
      type="button" ref={setNodeRef} {...attributes} {...(listeners as object)} aria-pressed={!!picked} onClick={onTap}
      className={cx('cut flex min-h-12 max-w-full select-none items-center gap-2 border text-left font-bold [-webkit-touch-callout:none]',
        small ? 'bg-black px-2 py-1 text-sm' : 'w-full bg-panel p-2', picked ? 'border-bright' : 'border-line', isDragging && 'invisible')}>
      <Avatar player={byId.get(id)} size={small ? 26 : 38} />
      <span className="min-w-0 flex-1 truncate">{name(id)}</span>
      {captain && <Crown aria-label="Captain" size={16} className="shrink-0 text-bright" />}
    </m.button>
  )
}

function Zone({ side, picked, onPlace, children, active }: { side: Side; picked: boolean; active: boolean; onPlace: () => void; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `team-${side}` })
  const team = useDraft((s) => s.teams[side])
  const patchTeam = useDraft((s) => s.patchTeam)
  const names = useLiveQuery(async () => (await db.teamNames.orderBy('usedAt').reverse().limit(12).toArray())) ?? []
  const [colors, setColors] = useState(false)
  return (
    <section ref={setNodeRef} aria-label={`Team ${side + 1}`}
      className={cx('cut relative flex min-w-0 flex-col border-2 bg-pit p-2.5 transition-shadow', isOver ? 'border-bright shadow-[0_0_38px_#f5c54299]' : active ? 'border-gold' : 'border-line')}>
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`Change color of ${team.name}`} onClick={() => setColors(true)} className="-ml-1 grid h-12 w-10 shrink-0 place-items-center">
          <span className="hex block h-7 w-6" style={{ background: team.color }} />
        </button>
        <input aria-label={`Name of team ${side + 1}`} list="team-names" maxLength={24} value={team.name} onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const known = names.find((n) => n.name === e.target.value)
            patchTeam(side, { name: e.target.value, ...(known ? { color: known.color } : {}) })
          }}
          className="title min-h-12 w-full min-w-0 flex-1 border-b border-line bg-transparent text-xl md:text-2xl text-cream focus:border-gold" />
      </div>
      <p className="num mt-1.5 text-xs font-semibold text-gold">{team.players.length} player{team.players.length === 1 ? '' : 's'}</p>
      <datalist id="team-names">{names.map((n) => <option key={n.id} value={n.name} />)}</datalist>
      <div className="mt-2 flex max-h-[34dvh] min-h-20 flex-1 flex-wrap content-start gap-1.5 overflow-y-auto">{children}</div>
      {picked && <Button tone="dark" className="mt-2 w-full px-1 text-sm" onClick={onPlace}>Put here</Button>}
      {colors && (
        <Sheet title="Team color" onClose={() => setColors(false)}>
          <div className="grid grid-cols-4 gap-3">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={team.color === c} onClick={() => { patchTeam(side, { color: c }); setColors(false) }}
                className={cx('grid h-16 place-items-center border-2 cut', team.color === c ? 'border-bright' : 'border-line')}><span className="hex block h-10 w-9" style={{ background: c }} /></button>
            ))}
          </div>
        </Sheet>
      )}
    </section>
  )
}

export function Teams({ onNext }: { onNext: () => void }) {
  const d = useDraft()
  const { byId, name } = usePlayers()
  const { matches } = useMatches()
  const [picked, setPicked] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 130, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )
  const strength = useMemo(() => careers(finishedIn(matches, 'all')), [matches])
  const pool = d.selected.filter((id) => id !== d.common && !d.teams.some((t) => t.players.includes(id)))
  const inTeam = picked ? d.teams.findIndex((t) => t.players.includes(picked)) : -1
  const everyone = d.selected.filter((id) => id !== d.common)

  const setBoth = (a: string[], b: string[]) => { d.patchTeam(0, { players: a, captain: null }); d.patchTeam(1, { players: b, captain: null }); setPicked(null) }
  const shuffle = () => {
    const list = [...everyone]
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j]!, list[i]!] }
    const half = Math.ceil(list.length / 2)
    setBoth(list.slice(0, half), list.slice(half))
  }
  const balance = () => {
    const per = (id: string) => { const c = strength.get(id); return c ? c.points.overall / c.matches : 25 }
    const list = [...everyone].sort((a, b) => per(b) - per(a))
    const sides: string[][] = [[], []]
    const sum = [0, 0]
    const cap = Math.ceil(list.length / 2)
    for (const id of list) {
      const i = sides[0]!.length >= cap ? 1 : sides[1]!.length >= cap ? 0 : sum[0]! <= sum[1]! ? 0 : 1
      sides[i]!.push(id)
      sum[i]! += per(id)
    }
    setBoth(sides[0]!, sides[1]!)
  }
  const drop = (e: DragEndEvent) => {
    setDragging(null)
    const over = e.over?.id
    if (over === 'team-0') d.assign(String(e.active.id), 0)
    else if (over === 'team-1') d.assign(String(e.active.id), 1)
    else if (over === 'pool') d.assign(String(e.active.id), null)
    setPicked(null)
  }
  const size = (i: Side) => d.teams[i].players.length + (d.common ? 1 : 0)
  const clash = d.teams[0].name.trim().toLowerCase() === d.teams[1].name.trim().toLowerCase()
  const problem = pool.length ? `${pool.length} player${pool.length > 1 ? 's' : ''} still without a team`
    : size(0) < 2 || size(1) < 2 ? 'Each team needs at least 2 players' : clash ? 'Give the teams different names' : ''

  return (
    <DndContext sensors={sensors} onDragStart={(e) => { setDragging(String(e.active.id)); setPicked(null); navigator.vibrate?.(15) }} onDragEnd={drop} onDragCancel={() => setDragging(null)}>
      <p className="mb-3 text-dim">Drag players onto a team, or tap a player and then a team.</p>
      <div className="sticky top-16 z-20 grid grid-cols-2 gap-2 bg-black py-1 md:gap-4">
        {([0, 1] as const).map((side) => (
          <Zone key={side} side={side} active={!!dragging || !!picked} picked={!!picked && inTeam !== side} onPlace={() => { d.assign(picked!, side); setPicked(null) }}>
            {d.teams[side].players.map((id) => <Card key={id} id={id} small picked={picked === id} captain={d.teams[side].captain === id} onTap={() => setPicked(picked === id ? null : id)} />)}
            {d.common && <span className="cut inline-flex min-h-12 max-w-full items-center gap-2 border border-dashed border-gold px-2 text-sm font-bold"><Users aria-hidden size={16} className="shrink-0 text-gold" /><span className="truncate">{name(d.common)}</span></span>}
          </Zone>
        ))}
      </div>
      {picked && inTeam >= 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button tone="ghost" className="px-2 text-sm" onClick={() => { const t = d.teams[inTeam as Side]; d.patchTeam(inTeam as Side, { captain: t.captain === picked ? null : picked }); setPicked(null) }}><Crown aria-hidden size={18} />{d.teams[inTeam as Side].captain === picked ? 'Remove captain' : 'Make captain'}</Button>
          <Button tone="ghost" className="px-2 text-sm" onClick={() => { d.assign(picked, null); setPicked(null) }}>Take out</Button>
        </div>
      )}
      <Pool>
        {pool.map((id) => <Card key={id} id={id} picked={picked === id} onTap={() => setPicked(picked === id ? null : id)} />)}
        {!pool.length && <p className="col-span-full py-5 text-center text-dim">Everyone has a team.</p>}
      </Pool>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button tone="dark" className="px-2 text-sm" onClick={shuffle}><Shuffle aria-hidden size={18} />Shuffle teams</Button>
        <Button tone="dark" className="px-2 text-sm" onClick={balance}><Scale aria-hidden size={18} />Balance teams</Button>
      </div>
      {(d.selected.length % 2 === 1 || d.common) && (
        <label className="mt-4 block"><span className="mb-1 block font-semibold">Common player</span>
          <span className="mb-2 block text-sm text-dim">Odd number today? One player can play for both teams.</span>
          <select className="field" value={d.common ?? ''} onChange={(e) => { d.setCommon(e.target.value || null); setPicked(null) }}>
            <option value="">Nobody</option>
            {d.selected.map((id) => <option key={id} value={id}>{name(id)}</option>)}
          </select>
        </label>
      )}
      <p role="status" className="mb-2 mt-5 min-h-6 text-center font-semibold text-amber">{problem}</p>
      <Button className="w-full" disabled={!!problem} onClick={onNext}>Next: overs and rules</Button>
      <DragOverlay dropAnimation={{ duration: 180 }}>
        {dragging && (
          <span className="cut flex rotate-[-4deg] scale-105 items-center gap-2 border-2 border-bright bg-raise p-2 font-bold shadow-[0_18px_40px_#000]">
            <Avatar player={byId.get(dragging)} size={38} /><span className="truncate">{name(dragging)}</span>
          </span>
        )}
      </DragOverlay>
    </DndContext>
  )
}

function Pool({ children }: { children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'pool' })
  return <div ref={setNodeRef} aria-label="Players without a team" role="group" className={cx('cut mt-3 grid min-h-20 grid-cols-2 gap-2 border border-dashed p-2 sm:grid-cols-3 md:grid-cols-4', isOver ? 'border-bright' : 'border-line')}>{children}</div>
}
