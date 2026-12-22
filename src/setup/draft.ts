import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_RULES, type MatchSetup, type Rules, type Side } from '../engine'

export interface DraftTeam { name: string; color: string; players: string[]; captain: string | null }
export interface Draft {
  step: number
  selected: string[]
  teams: [DraftTeam, DraftTeam]
  common: string | null
  rules: Rules
  rulesLoaded: boolean
  toss: { winner: Side; decision: 'bat' | 'bowl' } | null
}
const empty = (): Draft => ({
  step: 0, selected: [], common: null, rules: DEFAULT_RULES, rulesLoaded: false, toss: null,
  teams: [
    { name: 'Team A', color: '#F5C542', players: [], captain: null },
    { name: 'Team B', color: '#E8E8E8', players: [], captain: null },
  ],
})
interface Store extends Draft {
  patch: (p: Partial<Draft>) => void
  patchTeam: (side: Side, p: Partial<DraftTeam>) => void
  toggle: (id: string) => void
  /** Moves a player to a team, or back to the pool with null. */
  assign: (id: string, side: Side | null) => void
  setCommon: (id: string | null) => void
  reset: () => void
}
const without = (t: DraftTeam, id: string): DraftTeam => ({ ...t, players: t.players.filter((p) => p !== id), captain: t.captain === id ? null : t.captain })

export const useDraft = create<Store>()(
  persist(
    (set) => ({
      ...empty(),
      patch: (p) => set(p),
      patchTeam: (side, p) => set((s) => ({ teams: s.teams.map((t, i) => (i === side ? { ...t, ...p } : t)) as Draft['teams'] })),
      toggle: (id) => set((s) =>
        s.selected.includes(id)
          ? { selected: s.selected.filter((x) => x !== id), teams: s.teams.map((t) => without(t, id)) as Draft['teams'], common: s.common === id ? null : s.common }
          : { selected: [...s.selected, id] }),
      assign: (id, side) => set((s) => ({
        common: s.common === id ? null : s.common,
        teams: s.teams.map((t, i) => {
          if (i === side) return t.players.includes(id) ? t : { ...t, players: [...t.players, id] }
          return without(t, id)
        }) as Draft['teams'],
      })),
      setCommon: (id) => set((s) => ({ common: id, teams: id ? (s.teams.map((t) => without(t, id)) as Draft['teams']) : s.teams })),
      reset: () => set(empty()),
    }),
    { name: 'cb-draft' },
  ),
)

export function draftToSetup(d: Draft): MatchSetup {
  const toss = d.toss!
  const team = (i: Side) => {
    const t = d.teams[i]
    return { name: t.name.trim() || (i === 0 ? 'Team A' : 'Team B'), color: t.color, captain: t.captain, players: d.common ? [...t.players, d.common] : t.players }
  }
  return {
    teams: [team(0), team(1)], rules: d.rules, toss,
    battingFirst: toss.decision === 'bat' ? toss.winner : toss.winner === 0 ? 1 : 0,
  }
}
