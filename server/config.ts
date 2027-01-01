import type { CloudinaryConfig } from './photos.js'
import type { TelegramConfig } from './telegram.js'

export interface LiveConfig { socket: string; publish: string; secret: string }

/** The separate live server (see the README). Both values or none. */
function readLive(address = '', secret = ''): LiveConfig | null {
  if (!address.trim() || secret.trim().length < 16) return null
  try {
    const { host, protocol } = new URL(/^\w+:\/\//.test(address.trim()) ? address.trim() : `https://${address.trim()}`)
    const plain = protocol === 'http:' || protocol === 'ws:'
    return { socket: `${plain ? 'ws' : 'wss'}://${host}/live`, publish: `${plain ? 'http' : 'https'}://${host}/publish`, secret: secret.trim() }
  } catch { return null }
}

export function readEnv(env = process.env) {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = env
  const cloudinary: CloudinaryConfig | null = cloud && key && secret ? { cloud, key, secret } : null
  const token = env.TELEGRAM_BOT_TOKEN?.trim(), chat = env.TELEGRAM_CHAT_ID?.trim()
  const telegram: TelegramConfig | null = token && chat ? { token, chat } : null
  return { databaseUrl: env.DATABASE_URL, passcodeHash: env.GROUP_PASSCODE_HASH, sessionSecret: env.SESSION_SECRET, cloudinary, telegram, live: readLive(env.LIVE_URL, env.LIVE_SECRET) }
}
