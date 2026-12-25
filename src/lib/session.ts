import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface Prefs {
  sound: boolean
  vibrate: boolean
  set: (p: Partial<Pick<Prefs, 'sound' | 'vibrate'>>) => void
}
export const usePrefs = create<Prefs>()(
  persist((set) => ({ sound: false, vibrate: true, set: (p) => set(p) }), { name: 'cb-prefs' }),
)

interface Session {
  /** `local`: no server configured. `shared`: data goes to the group database. */
  mode: 'local' | 'shared'
  photos: boolean
  loggedIn: boolean
  online: boolean
  sync: 'idle' | 'syncing' | 'error'
  /** Address of the live server, when there is one. */
  live: string | null
  /** Connected to it right now. */
  realtime: boolean
  loginOpen: boolean
  loginDone: ((ok: boolean) => void) | null
  patch: (p: Partial<Session>) => void
}
export const useSession = create<Session>()(
  persist(
    (set) => ({
      mode: 'local', photos: false, loggedIn: false, online: navigator.onLine, sync: 'idle', live: null, realtime: false, loginOpen: false, loginDone: null,
      patch: (p) => set(p),
    }),
    { name: 'cb-session', partialize: (s) => ({ mode: s.mode, photos: s.photos, loggedIn: s.loggedIn }) },
  ),
)

export const canWrite = () => {
  const s = useSession.getState()
  return s.mode === 'local' || s.loggedIn
}

/** Resolves true when this device may change data, asking for the group passcode if necessary. */
export function requireLogin(): Promise<boolean> {
  if (canWrite()) return Promise.resolve(true)
  return new Promise((resolve) => useSession.getState().patch({ loginOpen: true, loginDone: resolve }))
}

export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'bad' }
interface Toasts { list: Toast[]; push: (text: string, tone?: Toast['tone']) => void }
let toastId = 0
export const useToasts = create<Toasts>()((set) => ({
  list: [],
  push: (text, tone = 'info') => {
    const id = ++toastId
    set((s) => ({ list: [...s.list.slice(-2), { id, text, tone }] }))
    setTimeout(() => set((s) => ({ list: s.list.filter((t) => t.id !== id) })), 3800)
  },
}))
export const toast = (text: string, tone?: Toast['tone']) => useToasts.getState().push(text, tone)
