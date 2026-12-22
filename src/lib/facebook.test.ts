import { expect, test } from 'vitest'
import { readFacebookLink } from './facebook'

test('a name is guessed only when the address holds one', () => {
  const name = (s: string) => readFacebookLink(s)?.name
  expect(name('https://www.facebook.com/rakib.hasan.73')).toBe('Rakib Hasan')
  expect(name('m.facebook.com/tanvir99?mibextid=abc')).toBe('Tanvir')
  expect(name('https://www.facebook.com/people/Rakib-Hasan/100012345678901/')).toBe('Rakib Hasan')
  expect(name(`https://facebook.com/people/${encodeURIComponent('রাকিব-হাসান')}/1000`)).toBe('রাকিব হাসান')
  expect(name('https://www.facebook.com/profile.php?id=100012345678901')).toBe('')
  expect(name('https://www.facebook.com/share/1AbCdEfG/')).toBe('')
  expect(name('See this profile https://www.facebook.com/share/1AbCdEfG/ now')).toBe('')
})

test('only real Facebook addresses are opened', () => {
  expect(readFacebookLink('http://facebook.com/arif')?.url).toBe('https://facebook.com/arif')
  for (const bad of ['', 'Arif', 'https://example.com/arif', 'https://facebook.com.evil.test/arif', 'https://notfacebook.com/arif', 'https://facebook.com', 'javascript:alert(1)']) expect(readFacebookLink(bad), bad).toBeNull()
})
