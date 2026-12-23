import { createHash } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { removePhoto } from './photos.js'

const cfg = { cloud: 'mine', key: 'k', secret: 's' }
afterEach(() => vi.unstubAllGlobals())

it('asks the photo host to remove exactly the match photo, and only our own', async () => {
  const send = vi.fn(async (_url: string, _init: { body: FormData }) => Response.json({ result: 'ok' }))
  vi.stubGlobal('fetch', send)
  await removePhoto(cfg, 'https://res.cloudinary.com/other/image/upload/v1/choco-boyz/moments/a.webp')
  await removePhoto(cfg, 'https://res.cloudinary.com/mine/image/upload/v1/choco-boyz/players/a.webp')
  expect(send).not.toHaveBeenCalled()
  await removePhoto(cfg, 'https://res.cloudinary.com/mine/image/upload/v1797931930/choco-boyz/moments/ab-12.webp')
  const [url, { body }] = send.mock.calls[0]!
  expect(url).toBe('https://api.cloudinary.com/v1_1/mine/image/destroy')
  expect(body.get('public_id')).toBe('choco-boyz/moments/ab-12')
  expect(body.get('signature')).toBe(createHash('sha1').update(`invalidate=true&public_id=choco-boyz/moments/ab-12&timestamp=${body.get('timestamp') as string}s`).digest('hex'))
  send.mockResolvedValueOnce(Response.json({ result: 'error' }, { status: 401 }))
  await expect(removePhoto(cfg, 'https://res.cloudinary.com/mine/image/upload/v1/choco-boyz/moments/a.webp')).rejects.toThrow('401')
})
