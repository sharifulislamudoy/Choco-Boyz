import { expect, test, vi } from 'vitest'
import type { Player } from './db'
import { planPlayers } from './playerSheet'

// The real module opens the browser's storage.
vi.mock('./db', () => ({ uuid: () => crypto.randomUUID() }))

const HEAD = ['Name', 'Nickname', 'Jersey', 'Role', 'Bats', 'Bowls']
const udoy: Player = { id: 'u', name: 'Shariful Islam Udoy', nickname: 'Udoy', photo: 'https://res.cloudinary.com/x.webp', jersey: '333', role: 'All-rounder', batting: 'Right', bowling: 'Right-arm medium', archived: false, deleted: false, dirty: 0, updatedAt: 1 }

test('new players are added, and missing details get sensible values', () => {
  const { add, problems } = planPlayers([HEAD, ['Babu', null, 11, 'all-rounder', 'Left', 'left-arm fast'], ['  Al   Imran '], [null], []], [udoy])
  expect(problems).toEqual([])
  expect(add[0]).toMatchObject({ name: 'Babu', jersey: '11', role: 'All-rounder', batting: 'Left', bowling: 'Left-arm fast', photo: null })
  expect(add[1]).toMatchObject({ name: 'Al Imran', batting: 'Right', bowling: 'Right-arm medium' })
  expect(Number(add[1]!.jersey)).toBeGreaterThan(0)
  expect(add[1]!.jersey).not.toBe('11')
})

test('a player who is already here keeps the photo and everything the sheet leaves empty', () => {
  const { add, update } = planPlayers([HEAD, ['Udoy', '', '', '', '', 'Right-arm fast']], [udoy])
  expect(add).toEqual([])
  expect(update).toHaveLength(1)
  expect(update[0]!.changes).toEqual(['Bowls: Right-arm medium → Right-arm fast'])
  expect(update[0]!.player).toMatchObject({ id: 'u', name: 'Shariful Islam Udoy', jersey: '333', photo: udoy.photo, bowling: 'Right-arm fast' })
  expect(planPlayers([HEAD, ['shariful islam udoy']], [udoy]).same).toEqual(['Shariful Islam Udoy'])
})

test('mistakes are reported and left out', () => {
  const p = planPlayers([HEAD, ['Asif', '', 'ten'], ['Anik'], ['ANIK'], ['', '', 5], ['Shakil', '', '', 'Captain']], [])
  expect(p.add.map((x) => x.name)).toEqual(['Anik'])
  expect(p.problems.map((x) => x.split(/[,:]/)[0])).toEqual(['Row 2', 'Row 4', 'Row 5', 'Row 6'])
  expect(() => planPlayers([['Foo']], [])).toThrow('Name')
  expect(planPlayers([['Name'], ...Array.from({ length: 60 }, (_, i) => [`P${i}`])], []).add.every((x, i, l) => l.findIndex((y) => y.jersey === x.jersey) === i)).toBe(true)
})
