import { replay } from '../engine'
import { db, type Match, type Moment, type Player, type SavedCopy, type Setting, type TeamName } from './db'
import { queueSync } from './sync'

interface Backup { app: 'choco-boyz'; version: 1; savedAt: number; players: Player[]; teamNames: TeamName[]; matches: Match[]; moments: Moment[]; settings: Setting[]; copies: SavedCopy[] }

export async function exportBackup() {
  const real = <T extends { demo?: boolean }>(l: T[]) => l.filter((x) => !x.demo)
  const data: Backup = {
    app: 'choco-boyz', version: 1, savedAt: Date.now(), players: real(await db.players.toArray()), teamNames: await db.teamNames.toArray(),
    matches: real(await db.matches.toArray()).filter((m) => !m.deleted), moments: real(await db.moments.toArray()).filter((m) => !m.deleted), settings: await db.settings.toArray(), copies: await db.copies.toArray(),
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  a.download = `choco-boyz-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

/** Adds what is missing and keeps whichever version of an item is newer. */
export async function importBackup(file: File): Promise<number> {
  let d: Backup
  try { d = JSON.parse(await file.text()) as Backup } catch { throw new Error('This is not a backup file') }
  if (d?.app !== 'choco-boyz' || d.version !== 1 || !Array.isArray(d.players) || !Array.isArray(d.matches) || !Array.isArray(d.moments)) throw new Error('This is not a Choco Boyz backup')
  try { for (const m of d.matches) if (!m.deleted) replay(m.setup, m.events) } catch { throw new Error('This backup is damaged') }
  d.matches = d.matches.filter((m) => !m.deleted)
  const safe = (p: unknown) => typeof p === 'string' && /^(data:image\/|https:\/\/)/.test(p)
  let n = 0
  await db.transaction('rw', db.players, db.teamNames, db.matches, db.moments, db.settings, async () => {
    for (const p of d.players) { const l = await db.players.get(p.id); if (!l || l.updatedAt < p.updatedAt) { await db.players.put({ ...p, photo: safe(p.photo) ? p.photo : null, dirty: 1 }); n++ } }
    for (const t of d.teamNames ?? []) if (!(await db.teamNames.get(t.id))) await db.teamNames.put({ ...t, dirty: 1 })
    for (const m of d.matches) { const l = await db.matches.get(m.id); if (!l || (!l.deleted && l.updatedAt < m.updatedAt && !l.conflict)) { await db.matches.put({ ...m, synced: l?.synced ?? [], owner: l?.owner ?? null, conflict: null, dirty: 1 }); n++ } }
    const gone = new Set((await db.matches.toArray()).filter((m) => m.deleted).map((m) => m.id))
    for (const m of d.moments) if (safe(m.photo) && !gone.has(m.matchId ?? '')) { const l = await db.moments.get(m.id); if (!l) { await db.moments.put({ ...m, dirty: 1 }); n++ } }
    for (const s of d.settings ?? []) if (!(await db.settings.get(s.key))) await db.settings.put({ ...s, dirty: 1 })
  })
  queueSync()
  return n
}
