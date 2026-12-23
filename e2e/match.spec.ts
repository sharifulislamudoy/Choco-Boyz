import { expect, test } from '@playwright/test'
import { addPlayers, noOverflow, noServer, run, setUpMatch, xlsx } from './helpers.js'

const NAMES = ['Arif', 'Babu', 'Chanchal', 'Dipu', 'Emon', 'Foysal']

test('a full two-over match, offline from the first ball, with a refresh mid-over', async ({ page, context }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await noServer(page)
  await page.goto('/')
  await page.getByRole('link', { name: 'Start Match' }).first().click()
  await addPlayers(page, NAMES)
  await setUpMatch(page, 2)
  // Wait until the app is cached, then go into airplane mode.
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await page.unroute('**/api/**')
  await context.setOffline(true)

  const score = page.getByTestId('score')
  // Over 1: 1, 4, wide, 0, 6 = 13 from 4 balls. The burst must not block the next tap.
  await run(page, 1)
  await run(page, 4)
  await expect(page.locator('[data-burst]')).toBeVisible()
  await page.getByRole('button', { name: 'Wide', exact: true }).click()
  await page.getByRole('button', { name: 'Wd', exact: true }).click()
  await run(page, 0)
  await run(page, 6)
  await expect(score).toContainText('12/0')
  await expect(score).toContainText('0.4')

  await page.reload()
  await expect(score).toContainText('12/0')
  await noOverflow(page)

  // First high ball is legal, the second is a no-ball with a free hit.
  await page.getByRole('button', { name: '1 Bounce' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '0', exact: true }).click()
  await expect(page.getByText('1 bounce used')).toBeVisible()
  await page.getByRole('button', { name: '1 Bounce' }).click()
  await expect(page.getByRole('heading', { name: /no ball/i })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '0', exact: true }).click()
  await expect(page.getByText('Free hit')).toBeVisible()
  await expect(score).toContainText('13/0')
  await page.getByRole('button', { name: 'Wicket', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Bowled' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Run Out' })).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await run(page, 0)

  // Over 2
  await expect(page.getByRole('region', { name: 'Next bowler' }).getByRole('button', { name: /Dipu.*Bowled last over/ })).toBeDisabled()
  await page.getByRole('button', { name: 'Emon' }).click()
  await page.getByRole('button', { name: 'Wicket', exact: true }).click()
  await page.getByRole('button', { name: 'Caught', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Foysal' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(score).toContainText('13/0')
  await page.getByRole('button', { name: 'Wicket', exact: true }).click()
  await page.getByRole('button', { name: 'Caught', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Foysal' }).click()
  await page.getByRole('region', { name: 'Next batter' }).getByRole('button', { name: 'Chanchal' }).click()
  for (const n of [0, 0, 2, 0, 0]) await run(page, n)

  // Chase of 16
  await expect(page.getByText('Target 16')).toBeVisible()
  await noOverflow(page)
  await page.getByRole('button', { name: 'Dipu' }).click()
  await page.getByRole('button', { name: 'Emon' }).click()
  await page.getByRole('button', { name: 'Arif' }).click()
  await page.getByRole('button', { name: 'Start innings' }).click()
  await run(page, 6)
  await run(page, 6)
  await expect(score).toContainText('Need 4 off 10')
  await run(page, 4)
  await expect(page.getByTestId('result')).toHaveText('Warriors won by 2 wickets')
  await expect(page.getByText('Player of the Match')).toBeVisible()
  await noOverflow(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Share' }).click()
  expect((await download).suggestedFilename()).toMatch(/choco-boyz-.*png/)

  // Still offline: it feeds history and rankings.
  await page.goto('/')
  await expect(page.locator('#matches').getByText('Warriors won by 2 wickets')).toBeVisible()
  await expect(page.locator('#rankings').getByText('Dipu')).toBeVisible()
  expect(errors).toEqual([])
})

test('a ball survives a refresh in the same instant as the tap', async ({ page }) => {
  await noServer(page)
  await page.goto('/start')
  await addPlayers(page, NAMES)
  await setUpMatch(page, 2)
  for (const total of [4, 8, 12]) {
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: '4 runs', exact: true }).evaluate((b: HTMLElement) => { b.click(); location.reload() })])
    await expect(page.getByTestId('score')).toContainText(`${total}/0`)
  }
})

test('editing a past ball recalculates, and flags what no longer fits', async ({ page }) => {
  await noServer(page)
  await page.goto('/start')
  await addPlayers(page, NAMES)
  await setUpMatch(page, 2)
  for (const n of [0, 1, 1, 1, 0, 0]) await run(page, n)
  await page.getByRole('button', { name: 'Emon' }).click()
  await run(page, 2)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('button', { name: 'Edit a past ball' }).click()
  await page.getByRole('button', { name: /^0\.1/ }).click()
  await page.getByRole('button', { name: 'Wide', exact: true }).last().click()
  await expect(page.getByText(/will need fixing/)).toBeVisible()
  await page.getByRole('button', { name: 'Save ball' }).click()
  await expect(page.getByText('a ball is missing')).toBeVisible()
  await page.getByRole('button', { name: 'Add a missing ball' }).click()
  await page.getByRole('button', { name: 'Save ball' }).click()
  await expect(page.getByText(/Tap a ball to change it/)).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByTestId('score')).toContainText('6/0')
  await expect(page.getByTestId('score')).toContainText('1.1')
})

test('every page fits at phone, tablet and laptop widths', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }) // no opening film here; it has its own test
  await noServer(page)
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Load demo data' }).click()
  await expect(page.getByRole('button', { name: 'Remove demo data' })).toBeVisible()
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 360 ? 740 : 900 })
    for (const path of ['/', '/history', '/settings', '/start']) {
      await page.goto(path)
      await page.waitForTimeout(300)
      await noOverflow(page)
    }
    await page.goto('/history')
    await page.locator('a[href^="/match/"]').first().click()
    await expect(page.getByText('Runs per over')).toBeVisible()
    await noOverflow(page)
    await page.goto('/')
    await page.locator('#squad a[href^="/players/"]').first().click()
    await expect(page.getByRole('heading', { name: 'Bowling' })).toBeVisible()
    await noOverflow(page)
  }
  await page.goto('/')
  const like = page.locator('#moments').getByRole('button', { name: /like/i }).first()
  await like.click()
  await like.click()
  await expect(like).toHaveAttribute('aria-label', 'Liked, 1 like')
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Remove demo data' }).click()
  await expect(page.getByRole('button', { name: 'Load demo data' })).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('Empty dressing room')).toBeVisible()
})

test('the opening film ends on the home page, can be skipped, and stays away elsewhere', async ({ page }) => {
  await noServer(page)
  await page.goto('/')
  await expect(page.getByTestId('intro')).toBeVisible()
  await expect(page.getByTestId('intro')).toBeHidden({ timeout: 15000 })
  await expect(page.getByRole('heading', { level: 1, name: 'Choco Boyz' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByTestId('intro')).toBeHidden({ timeout: 8000 })
  await page.goto('/history')
  await expect(page.getByTestId('intro')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.getByTestId('intro')).toHaveCount(0)
})

test('a photo can be fitted by hand, and the player edited later', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await noServer(page)
  await page.goto('/start')
  await page.getByRole('button', { name: 'New Player' }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Rakib H')

  // A tall "screenshot": red on the left, blue on the right. Drag to the right edge and zoom in.
  const shot = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 800; const x = c.getContext('2d')!; x.fillStyle = '#f00'; x.fillRect(0, 0, 200, 800); x.fillStyle = '#00f'; x.fillRect(200, 0, 200, 800); return c.toDataURL('image/png').split(',')[1]! })
  await page.locator('form input[type=file]').setInputFiles({ name: 'shot.png', mimeType: 'image/png', buffer: Buffer.from(shot, 'base64') })
  await expect(page.getByRole('heading', { name: 'Fit the photo' })).toBeVisible()
  await page.getByLabel('Zoom').fill('0.5')
  const box = (await page.getByTestId('crop').locator('..').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.9, box.y + 100)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.05, box.y + 100, { steps: 4 })
  await page.mouse.up()
  await noOverflow(page)
  await page.getByRole('button', { name: 'Use photo' }).click()
  const pixel = await page.locator('form img').evaluate(async (im: HTMLImageElement) => { await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d')!; x.drawImage(im, 0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data] })
  expect(pixel[2]).toBeGreaterThan(200)
  expect(pixel[0]).toBeLessThan(60)
  await page.getByLabel('Jersey').fill('7')
  await page.getByRole('button', { name: 'Save player' }).click()

  await page.goto('/')
  await page.locator('#squad a[href^="/players/"]').first().click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.getByLabel('Jersey').fill('10')
  await page.getByRole('button', { name: 'Save player' }).click()
  await expect(page.getByText('#10')).toBeVisible()
})

test('players come in from an Excel file, and a second upload only changes what differs', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await noServer(page)
  await page.goto('/')
  const upload = async (rows: (string | number)[][]) => {
    await page.locator('#squad input[type=file]').setInputFiles({ name: 'players.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xlsx(rows) })
    await expect(page.getByRole('heading', { name: 'Players from Excel' })).toBeVisible()
  }
  const head = ['Name', 'Nickname', 'Jersey', 'Role', 'Bats', 'Bowls']
  await upload([head, ['Babu', '', 11, 'All-rounder', 'Left', 'Left-arm fast'], ['Al-amin', '', '', '', '', '']])
  await noOverflow(page)
  await page.getByRole('button', { name: 'Add 2 players' }).click()
  await expect(page.locator('#squad a[href^="/players/"]')).toHaveCount(2)

  await upload([head, ['babu', '', 12], ['Al Amin'], ['Sojol', '', '', '', 'Up', '']])
  await expect(page.getByText(/“Up”/)).toBeVisible()
  await page.getByRole('button', { name: 'Update 1 player' }).click()
  await expect(page.locator('#squad a[href^="/players/"]')).toHaveCount(2)
  await expect(page.getByLabel('Jersey 12')).toBeVisible()

  await page.getByRole('button', { name: 'Edit Babu' }).click()
  await expect(page.getByLabel('Bats')).toHaveValue('Left')
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Babu Mia')
  await page.getByRole('button', { name: 'Save player' }).click()
  await expect(page.getByRole('heading', { name: 'Babu Mia' })).toBeVisible()
})

test('the Excel preview stays open and corrects itself when the squad arrives late', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await noServer(page)
  await page.goto('/')
  await page.locator('#squad input[type=file]').setInputFiles({ name: 'players.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xlsx([['Name', 'Jersey'], ['Babu', 9], ['Anik', 14]]) })
  await expect(page.getByRole('button', { name: 'Add 2 players' })).toBeVisible()
  const other = await context.newPage()
  await noServer(other)
  await other.goto('/start')
  await addPlayers(other, ['Babu'])
  await page.bringToFront()
  await page.getByRole('button', { name: 'Add 1 player, update 1' }).click()
  await expect(page.locator('#squad a[href^="/players/"]')).toHaveCount(2)
})
