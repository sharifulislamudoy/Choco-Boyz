import { create } from 'zustand'

interface InstallPrompt extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}
interface Install {
  event: InstallPrompt | null
  installed: boolean
  help: boolean
  setHelp: (help: boolean) => void
  install: () => Promise<void>
}
const standalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export const useInstall = create<Install>()((set, get) => ({
  event: null,
  installed: standalone(),
  help: false,
  setHelp: (help) => set({ help }),
  install: async () => {
    const { event } = get()
    if (!event) { set({ help: true }); return }
    await event.prompt()
    await event.userChoice
    set({ event: null })
  },
}))

export function watchInstall() {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ event: e as InstallPrompt }) })
  addEventListener('appinstalled', () => useInstall.setState({ installed: true, event: null, help: false }))
}

export const platform = (): 'ios' | 'android' | 'desktop' => {
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  return /Android/.test(ua) ? 'android' : 'desktop'
}
