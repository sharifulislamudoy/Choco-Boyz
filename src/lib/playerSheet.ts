import { type Player, type Role, uuid } from './db'

export const ROLES: Role[] = ['All-rounder', 'Batter', 'Bowler', 'Wicketkeeper']
export const STYLES = ['Right-arm fast', 'Right-arm medium', 'Right-arm spin', 'Left-arm fast', 'Left-arm medium', 'Left-arm spin', 'Does not bowl']

type Fields = Pick<Player, 'name' | 'nickname' | 'jersey' | 'role' | 'batting' | 'bowling'>
type Saved = Omit<Player, 'dirty' | 'updatedAt'>
export interface SheetPlan {
  add: Saved[]
  update: { player: Saved; changes: string[] }[]
  /** Already in the squad exactly like this */
  same: string[]
  /** Rows left out, with the reason */
  problems: string[]
}

const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim().replace(/\s+/g, ' ')
/** "Al-amin", "Al amin" and "AL AMIN" are the same person. */
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '')
const LABELS: [keyof Fields, string, RegExp][] = [
  ['name', 'Name', /^(player )?name$/i], ['nickname', 'Nickname', /^nick ?name$/i], ['jersey', 'Jersey', /^jersey/i],
  ['role', 'Role', /^role$/i], ['batting', 'Bats', /^bat/i], ['bowling', 'Bowls', /^bowl/i],
]

/** Works out what an uploaded sheet would do. An empty cell never clears anything on a player who is already here. */
export function planPlayers(rows: unknown[][], squad: Player[], random = Math.random): SheetPlan {
  const top = rows.findIndex((r) => r.some((c) => LABELS[0]![2].test(text(c))))
  if (top < 0) throw new Error('The first row needs a column called Name')
  const column = LABELS.map(([field, label, match]) => ({ field, label, at: rows[top]!.findIndex((c) => match.test(text(c))) })).filter((c) => c.at >= 0)

  const here = squad.filter((p) => !p.deleted && !p.demo)
  const plan: SheetPlan = { add: [], update: [], same: [], problems: [] }
  const seen = new Set<string>()
  const shirts = new Set(here.map((p) => p.jersey))
  const blank: Saved[] = []

  rows.slice(top + 1).forEach((row, i) => {
    const line = `Row ${top + i + 2}`
    const got: Partial<Fields> = {}
    const bad: string[] = []
    for (const { field, label, at } of column) {
      const v = text(row[at])
      if (!v) continue
      const pick = <T extends string>(list: readonly T[]) => list.find((x) => x.toLowerCase() === v.toLowerCase())
      if (field === 'name' || field === 'nickname') { if (v.length > (field === 'name' ? 40 : 20)) bad.push(`${label} is too long`); else got[field] = v }
      else if (field === 'jersey') { if (/^\d{1,3}$/.test(v)) got.jersey = v; else bad.push(`Jersey “${v}” is not a number up to 999`) }
      else if (field === 'batting') { const x = /^left/i.test(v) ? 'Left' : /^right/i.test(v) ? 'Right' : null; if (x) got.batting = x; else bad.push(`Bats “${v}” should be Right or Left`) }
      else if (field === 'role') { const x = pick(ROLES); if (x) got.role = x; else bad.push(`Role “${v}” is not one of ${ROLES.join(', ')}`) }
      else { const x = pick(STYLES); if (x) got.bowling = x; else bad.push(`Bowls “${v}” is not one of ${STYLES.join(', ')}`) }
    }
    if (!got.name) { if (Object.keys(got).length || bad.length) plan.problems.push(`${line}: the name is missing`); return }
    if (bad.length) { plan.problems.push(`${line}, ${got.name}: ${bad.join('. ')}`); return }

    const keys = [got.name, got.nickname].filter((x) => !!x).map((x) => key(x!))
    const twins = here.filter((p) => keys.includes(key(p.name)) || (!!p.nickname && keys.includes(key(p.nickname))))
    const old = twins.find((p) => key(p.name) === keys[0]) ?? twins[0]
    if (keys.some((k) => seen.has(k)) || (old && seen.has(old.id))) { plan.problems.push(`${line}, ${got.name}: this player is in the sheet twice`); return }
    keys.forEach((k) => seen.add(k))

    if (old) {
      seen.add(old.id)
      const { dirty: _d, updatedAt: _u, ...rest } = old
      // Only the short name was given: keep the full one.
      if (key(got.name) !== key(old.name) && key(got.name) === key(old.nickname)) delete got.name
      const changes = LABELS.filter(([f]) => got[f] !== undefined && got[f] !== old[f] && !(f === 'name' && key(got.name!) === key(old.name))).map(([f, label]) => ({ f, note: `${label}: ${old[f] || 'none'} → ${got[f]}` }))
      if (!changes.length) { plan.same.push(old.name); return }
      const player = { ...rest, ...Object.fromEntries(changes.map(({ f }) => [f, got[f]])) }
      if (got.jersey) shirts.add(got.jersey)
      plan.update.push({ player, changes: changes.map((c) => c.note) })
      return
    }
    const player: Saved = { id: uuid(), nickname: '', jersey: '', role: 'All-rounder', batting: 'Right', bowling: STYLES[1]!, ...got, name: got.name, photo: null, archived: false, deleted: false }
    if (player.jersey) shirts.add(player.jersey)
    else blank.push(player)
    plan.add.push(player)
  })

  // New players without a number get a random free one.
  const free = Array.from({ length: 99 }, (_, i) => String(i + 1)).filter((n) => !shirts.has(n))
  for (const p of blank) p.jersey = free.splice(Math.floor(random() * free.length), 1)[0] ?? ''
  return plan
}
