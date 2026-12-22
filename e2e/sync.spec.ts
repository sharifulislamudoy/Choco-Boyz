import { expect, test } from '@playwright/test'
import { addPlayers, run, setUpMatch } from './helpers.js'

test('one phone scores, another watches, takes over, and a clash keeps both versions', async ({ browser }) => {
  const one = await browser.newContext()
  const a = await one.newPage()
  await a.goto('/start')
  await a.getByLabel(/Needed once/).fill('wrong')
  await a.getByRole('button', { name: 'Unlock' }).click()
  await expect(a.getByText('That passcode is not right.')).toBeVisible()
  await a.getByLabel(/Needed once/).fill('friday')
  await a.getByRole('button', { name: 'Unlock' }).click()
  await addPlayers(a, ['Arif', 'Babu', 'Chanchal', 'Dipu', 'Emon', 'Foysal'])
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

  // Back online: nothing is overwritten, the scorer chooses.
  await one.setOffline(false)
  await expect(a.getByRole('heading', { name: 'Two versions' })).toBeVisible({ timeout: 10000 })
  await expect(a.getByText('Kings 13/0 (0.4)')).toBeVisible()
  await expect(a.getByText('Kings 15/0 (0.4)')).toBeVisible()
  await a.getByRole('button', { name: 'Keep this one' }).first().click()
  await expect(a.getByTestId('score')).toContainText('13/0')
  await expect.poll(async () => {
    const r = await a.request.get('/api/live')
    const m = (await r.json()).matches.find((x: { id: string }) => x.id === id)
    return m.events.at(-1).runs
  }).toBe(1)
  await a.goto('/settings')
  await expect(a.getByText('Saved copies')).toBeVisible()
  await one.close()
  await two.close()
})
