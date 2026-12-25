import { expect, type Page, test } from '@playwright/test'
import { addPlayers, run, setUpMatch } from './helpers.js'

const NAMES = ['Arif', 'Babu', 'Chanchal', 'Dipu', 'Emon', 'Foysal']
// Both use the same small test server, one after the other.
test.describe.configure({ mode: 'serial' })

test('one phone scores, another watches, takes over, and a clash keeps both versions', async ({ browser }) => {
  const one = await browser.newContext()
  const a = await one.newPage()
  await a.goto('/start')
  await a.getByLabel(/Needed once/).fill('wrong')
  await a.getByRole('button', { name: 'Unlock' }).click()
  await expect(a.getByText('That passcode is not right.')).toBeVisible()
  await a.getByLabel(/Needed once/).fill('friday')
  await a.getByRole('button', { name: 'Unlock' }).click()
  await addPlayers(a, NAMES)
  await setUpMatch(a, 2)
  await run(a, 4)
  await run(a, 2)
  await expect(a.getByText('Saved', { exact: true })).toBeVisible()
  const url = a.url()
  const id = url.split('/').pop()!

  // A visitor without the passcode watches it live.
  const two = await browser.newContext({ reducedMotion: 'reduce' })
  const b = await two.newPage()
  await b.goto('/')
  await b.getByRole('link', { name: /Live now/ }).click()
  await expect(b.getByText('6/0').first()).toBeVisible()
  await run(a, 6)
  await expect(b.getByTestId('live-stage')).toHaveAttribute('data-clip', 'six', { timeout: 15000 })
  await expect(b.getByText('12/0').first()).toBeVisible({ timeout: 15000 })

  // The first phone goes offline and keeps scoring; the second takes over.
  await one.setOffline(true)
  await run(a, 1)
  await b.getByRole('button', { name: 'Take over scoring' }).click()
  await b.getByLabel(/Needed once/).fill('friday')
  await b.getByRole('button', { name: 'Unlock' }).click()
  await expect(b.getByTestId('score')).toContainText('12/0')
  await run(b, 3)
  await expect(b.getByText('Saved', { exact: true })).toBeVisible()

  // Back online: this phone follows the live match, and offers the ball it never sent.
  await one.setOffline(false)
  await expect(a.getByRole('button', { name: /Another phone took over/ })).toBeVisible({ timeout: 10000 })
  await a.goto(`/match/${id}`)
  await expect(a.getByText('15/0').first()).toBeVisible()
  await a.getByRole('button', { name: /Another phone took over/ }).click()
  await expect(a.getByText('Kings 15/0 (0.4)')).toBeVisible()
  await expect(a.getByText('Kings 13/0 (0.4)')).toBeVisible()
  await a.getByRole('button', { name: 'Keep this one' }).last().click()
  await expect(a.getByText('13/0').first()).toBeVisible()
  await expect.poll(async () => {
    const r = await a.request.get('/api/live')
    const m = (await r.json()).matches.find((x: { id: string }) => x.id === id)
    return m.events.at(-1).runs
  }).toBe(1)
  await a.goto('/settings')
  await expect(a.getByText('Saved copies')).toBeVisible()

  // The other phone deletes the match: it disappears here too, with its balls and saved copies.
  await b.goto('/matches')
  await b.getByRole('button', { name: /^Delete Kings/ }).click()
  await b.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(b.getByText('No matches yet')).toBeVisible()
  await expect.poll(async () => (await b.request.get('/api/live').then((r) => r.json())).matches.some((x: { id: string }) => x.id === id), { timeout: 10000 }).toBe(false)
  await a.getByRole('button', { name: 'Sync now' }).click()
  await expect(a.getByText('Saved copies')).toHaveCount(0)
  await a.goto(`/match/${id}`)
  await expect(a.getByText('Match not found')).toBeVisible()
  const left = await a.evaluate((x) => new Promise<{ events: unknown[]; setup: object }>((done) => { const r = indexedDB.open('choco-boyz'); r.onsuccess = () => { const q = r.result.transaction('matches').objectStore('matches').get(x); q.onsuccess = () => done(q.result) } }), id)
  expect(left).toMatchObject({ events: [], setup: {} })
  await one.close()
  await two.close()
})

test('a phone whose battery died catches up with everything the next phone scored', async ({ browser }) => {
  const unlock = async (p: Page) => { await p.getByLabel(/Needed once/).fill('friday'); await p.getByRole('button', { name: 'Unlock' }).click() }
  const one = await browser.newContext()
  let a = await one.newPage()
  await a.goto('/start')
  await unlock(a)
  // The players from the test before are still on this server.
  for (const n of NAMES) await a.getByRole('button', { name: new RegExp(`^${n} `) }).click()
  await setUpMatch(a, 1)
  await run(a, 4)
  await expect(a.getByText('Saved', { exact: true })).toBeVisible()
  const id = a.url().split('/').pop()!
  // One ball never leaves the phone, then the battery is empty.
  await one.setOffline(true)
  await run(a, 1)
  await expect(a.getByTestId('score')).toContainText('5/0')
  await a.close()

  const two = await browser.newContext({ reducedMotion: 'reduce' })
  const b = await two.newPage()
  await b.goto(`/match/${id}`)
  await b.getByRole('button', { name: 'Take over scoring' }).click()
  await unlock(b)
  await expect(b.getByTestId('score')).toContainText('4/0')
  for (const n of [1, 6, 0, 0, 0]) await run(b, n)
  await b.getByRole('button', { name: 'Dipu' }).click()
  await b.getByRole('button', { name: 'Emon' }).click()
  await b.getByRole('button', { name: 'Arif' }).click()
  await b.getByRole('button', { name: 'Start innings' }).click()
  for (const n of [6, 4]) await run(b, n)
  await expect(b.getByText('Saved', { exact: true })).toBeVisible()

  // Charged again: opened on the scoring page, exactly where it was left.
  await one.setOffline(false)
  a = await one.newPage()
  await a.goto(`/score/${id}`)
  await expect(a.getByText('10/0').first()).toBeVisible({ timeout: 10000 })
  await expect(a.getByRole('button', { name: /Another phone took over/ })).toBeVisible()
  // And it keeps following, without a reload.
  await run(b, 2)
  await expect(b.getByTestId('result')).toHaveText(/Warriors won/)
  await expect(a.getByText(/Warriors won by/).first()).toBeVisible({ timeout: 20000 })
  await one.close()
  await two.close()
})
