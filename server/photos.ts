import { createHash } from 'node:crypto'

export interface CloudinaryConfig { cloud: string; key: string; secret: string }

/** Checks what the file really is, not what it claims to be. */
export function readImage(dataUrl: string): Buffer | null {
  const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!m) return null
  const b = Buffer.from(m[2]!, 'base64')
  if (b.length < 32 || b.length > 2_100_000) return null
  const webp = b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP'
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  const png = b.readUInt32BE(0) === 0x89504e47
  return webp || jpeg || png ? b : null
}

export async function uploadPhoto(cfg: CloudinaryConfig, kind: string, id: string, dataUrl: string): Promise<string> {
  const signed: Record<string, string> = {
    allowed_formats: 'webp,jpg,png', folder: `choco-boyz/${kind}`, overwrite: 'true', public_id: id, timestamp: String(Math.floor(Date.now() / 1000)),
  }
  const base = Object.keys(signed).sort().map((k) => `${k}=${signed[k]}`).join('&')
  const form = new FormData()
  for (const [k, v] of Object.entries(signed)) form.set(k, v)
  form.set('api_key', cfg.key)
  form.set('signature', createHash('sha1').update(base + cfg.secret).digest('hex'))
  form.set('file', dataUrl)
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloud}/image/upload`, { method: 'POST', body: form })
  if (!res.ok) throw new Error(`Cloudinary refused the upload (${res.status})`)
  const { secure_url } = (await res.json()) as { secure_url: string }
  return secure_url
}
