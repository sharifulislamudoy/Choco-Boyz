import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline/promises'
import { hashPasscode } from './auth.js'

const rl = createInterface({ input: process.stdin, output: process.stdout })
const passcode = (await rl.question('Choose a group passcode (8 characters or more): ')).trim()
rl.close()
if (passcode.length < 8) {
  console.error('Too short. Use at least 8 characters.')
  process.exit(1)
}
console.log('\nPut these two lines in .env, and add the same two in Vercel:\n')
console.log(`GROUP_PASSCODE_HASH=${hashPasscode(passcode)}`)
console.log(`SESSION_SECRET=${randomBytes(32).toString('hex')}`)
