import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

export function hashPasscode(passcode: string): string {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${scryptSync(passcode, salt, 32).toString('hex')}`
}

export function checkPasscode(passcode: string, stored: string): boolean {
  const [salt, hash] = stored.trim().split(':')
  if (!salt || !hash) return false
  const want = Buffer.from(hash, 'hex')
  return want.length === 32 && timingSafeEqual(scryptSync(passcode, Buffer.from(salt, 'hex'), 32), want)
}

export const SESSION_SECONDS = 90 * 24 * 60 * 60

/** The signature covers the passcode hash, so changing the passcode logs every device out. */
const sign = (expires: string, secret: string, passcodeHash: string) =>
  createHmac('sha256', secret).update(`${expires}.${passcodeHash}`).digest('base64url')

export function createSession(secret: string, passcodeHash: string, now = Date.now()): string {
  const expires = String(now + SESSION_SECONDS * 1000)
  return `${expires}.${sign(expires, secret, passcodeHash)}`
}

export function validSession(token: string | undefined, secret: string, passcodeHash: string, now = Date.now()): boolean {
  const [expires, mac] = token?.split('.') ?? []
  if (!expires || !mac || !(Number(expires) > now)) return false
  const a = Buffer.from(mac)
  const b = Buffer.from(sign(expires, secret, passcodeHash))
  return a.length === b.length && timingSafeEqual(a, b)
}

export const fingerprint = (value: string, secret: string) => createHash('sha256').update(`${secret}:${value}`).digest('hex').slice(0, 24)
