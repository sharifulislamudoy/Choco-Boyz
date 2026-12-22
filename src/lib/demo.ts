import { DEFAULT_RULES, type MatchSetup } from '../engine'
import { simulateMatch } from '../engine/simulate'
import { db, type Role, uuid } from './db'

const NAMES: [string, string, Role][] = [
  ['Demo Rahim', 'Rocket', 'All-rounder'], ['Demo Karim', 'Wall', 'Batter'], ['Demo Sajid', 'Yorker', 'Bowler'], ['Demo Tanvir', 'Gloves', 'Wicketkeeper'],
  ['Demo Nayeem', 'Slogger', 'Batter'], ['Demo Imran', 'Spinner', 'Bowler'], ['Demo Rafi', 'Captain', 'All-rounder'], ['Demo Hasan', 'Turbo', 'Bowler'],
  ['Demo Shuvo', 'Sixer', 'Batter'], ['Demo Fahim', 'Flash', 'All-rounder'], ['Demo Rony', 'Tiger', 'Bowler'], ['Demo Arif', 'Doc', 'Batter'],
]

async function picture(i: number) {
  const tall = i % 3 === 1
  const c = document.createElement('canvas')
  c.width = 800
  c.height = tall ? 1000 : 600
  const g = c.getContext('2d')!
  const grad = g.createLinearGradient(0, 0, c.width, c.height)
  grad.addColorStop(0, ['#7a5518', '#1b1b1b', '#3b2a08'][i % 3]!)
  grad.addColorStop(1, '#000')
  g.fillStyle = grad
  g.fillRect(0, 0, c.width, c.height)
  const img = new Image()
  img.src = '/brand/hex.webp'
  await img.decode().catch(() => {})
  g.globalCompositeOperation = 'lighten'
  if (img.width) g.drawImage(img, c.width / 2 - 200, c.height / 2 - 222, 400, 445)
  g.globalCompositeOperation = 'source-over'
  return { photo: c.toDataURL('image/webp', 0.8), width: c.width, height: c.height }
}

/** Demo rows are marked, never leave this device, and go away with one tap. */
export async function loadDemo() {
  await clearDemo()
  const now = Date.now()
  const players = NAMES.map(([name, nickname, role], i) => ({
    id: uuid(), name, nickname, role, photo: null, jersey: String([7, 18, 99, 1, 45, 10, 17, 11, 8, 23, 3, 66][i]), batting: i % 4 === 1 ? ('Left' as const) : ('Right' as const),
    bowling: i % 2 ? 'Right-arm spin' : 'Right-arm medium', archived: false, deleted: false, demo: true, dirty: 0 as const, updatedAt: now,
  }))
  const matches = [21, 14, 7, 1].map((days, k) => {
    const ids = players.map((p) => p.id)
    const order = [...ids.slice(k * 2), ...ids.slice(0, k * 2)]
    const setup: MatchSetup = {
      teams: [{ name: 'Demo Kings', color: '#F5C542', players: order.filter((_, i) => i % 2 === 0), captain: order[0] }, { name: 'Demo Warriors', color: '#2ED3FF', players: order.filter((_, i) => i % 2 === 1), captain: order[1] }],
      rules: { ...DEFAULT_RULES }, toss: { winner: k % 2 ? 1 : 0, decision: 'bat' }, battingFirst: k % 2 ? 1 : 0,
    }
    const createdAt = now - days * 86400_000
    return { id: uuid(), createdAt, updatedAt: createdAt, status: 'finished' as const, setup, events: simulateMatch(setup, 40 + k), deleted: false, demo: true, dirty: 0 as const, synced: [], owner: null }
  })
  const moments = await Promise.all([0, 1, 2, 3].map(async (i) => ({ id: uuid(), ...(await picture(i)), caption: ['Demo: the winning six', 'Demo: captains at the toss', 'Demo: that catch', 'Demo: full squad'][i]!, matchId: matches[i]!.id, createdAt: now - i * 1000, updatedAt: now, likes: 0, deleted: false, demo: true, dirty: 0 as const })))
  await db.transaction('rw', db.players, db.matches, db.moments, async () => {
    await db.players.bulkPut(players)
    await db.matches.bulkPut(matches)
    await db.moments.bulkPut(moments)
  })
}

export async function clearDemo() {
  await db.transaction('rw', db.players, db.matches, db.moments, db.likes, async () => {
    const moments = (await db.moments.toArray()).filter((m) => m.demo).map((m) => m.id)
    await db.players.filter((x) => !!x.demo).delete()
    await db.matches.filter((x) => !!x.demo).delete()
    await db.moments.bulkDelete(moments)
    await db.likes.where('momentId').anyOf(moments).delete()
  })
}
