import type { CloudinaryConfig } from './photos.js'

export function readEnv(env = process.env) {
  const { CLOUDINARY_CLOUD_NAME: cloud, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = env
  const cloudinary: CloudinaryConfig | null = cloud && key && secret ? { cloud, key, secret } : null
  return { databaseUrl: env.DATABASE_URL, passcodeHash: env.GROUP_PASSCODE_HASH, sessionSecret: env.SESSION_SECRET, cloudinary }
}
