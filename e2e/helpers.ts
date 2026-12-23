import { strToU8, zipSync } from 'fflate'
import { expect, type Page } from '@playwright/test'

/** Local-only mode: the app behaves as if no API was deployed. */
export const noServer = (page: Page) => page.route('**/api/**', (r) => r.fulfill({ status: 404, body: 'none' }))

export async function addPlayers(page: Page, names: string[]) {
  for (const n of names) {
    await page.getByRole('button', { name: 'New Player' }).click()
    await page.getByLabel('Name', { exact: true }).fill(n)
    await page.getByRole('button', { name: 'Save player' }).click()
    await expect(page.getByRole('button', { name: `Edit ${n}` })).toBeVisible()
  }
}

export async function setUpMatch(page: Page, overs: number) {
  await page.getByRole('button', { name: 'Make teams' }).click()
  const zone = (i: number) => page.getByRole('region', { name: `Team ${i}`, exact: true })
  // One by dragging, the rest by tapping.
  const card = page.getByRole('group', { name: 'Players without a team' }).getByRole('button', { name: 'Arif' })
  const from = (await card.boundingBox())!
  const to = (await zone(1).boundingBox())!
  await page.mouse.move(from.x + 40, from.y + 20)
  await page.mouse.down()
  await page.mouse.move(from.x + 60, from.y, { steps: 4 })
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 })
  await page.mouse.up()
  await expect(zone(1).getByRole('button', { name: 'Arif' })).toBeVisible()
  for (const [name, team] of [['Babu', 1], ['Chanchal', 1], ['Dipu', 2], ['Emon', 2], ['Foysal', 2]] as const) {
    await page.getByRole('group', { name: 'Players without a team' }).getByRole('button', { name }).click()
    await zone(team).getByRole('button', { name: 'Put here' }).click()
    await expect(zone(team).getByRole('button', { name })).toBeVisible()
  }
  await page.getByLabel('Name of team 1').fill('Kings')
  await page.getByLabel('Name of team 2').fill('Warriors')
  await page.getByRole('button', { name: 'Next: overs and rules' }).click()
  await page.getByRole('button', { name: '5', exact: true }).click()
  for (let i = 5; i > overs; i--) await page.getByRole('button', { name: 'Overs: less' }).click()
  await page.getByRole('button', { name: 'Next: toss' }).click()
  await page.getByRole('button', { name: 'Toss', exact: true }).last().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Kings' }).click()
  await page.getByRole('button', { name: 'Batting' }).click()
  await page.getByRole('button', { name: 'Next: openers' }).click()
  await page.getByRole('button', { name: 'Arif' }).click()
  await page.getByRole('button', { name: 'Babu' }).click()
  await page.getByRole('button', { name: 'Dipu' }).click()
  await page.getByRole('button', { name: 'Start match' }).click()
  await expect(page.getByTestId('score')).toContainText('0/0')
}

export async function noOverflow(page: Page) {
  const wide = await page.evaluate(() => {
    const w = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth <= w) return []
    return [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 5).map((e) => `${e.tagName}.${e.className}`)
  })
  expect(wide).toEqual([])
}
export const run = (page: Page, n: number) => page.getByRole('button', { name: `${n} run${n === 1 ? '' : 's'}`, exact: true }).click()

/** The smallest workbook Excel would open. */
export function xlsx(rows: (string | number)[][]) {
  const cell = (v: string | number, r: number, c: number) => { const ref = `${String.fromCharCode(65 + c)}${r + 1}`; return typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : v ? `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>` : '' }
  const x = (s: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${s}`)
  const ns = 'http://schemas.openxmlformats.org'
  return Buffer.from(zipSync({
    '[Content_Types].xml': x(`<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`),
    '_rels/.rels': x(`<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="r1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': x(`<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Players" sheetId="1" r:id="r1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': x(`<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="r1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    'xl/worksheets/sheet1.xml': x(`<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i, c)).join('')}</row>`).join('')}</sheetData></worksheet>`),
  }))
}
