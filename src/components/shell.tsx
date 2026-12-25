import { ArrowLeft, CloudOff, CloudUpload, Download, HardDrive, MonitorSmartphone, Plus, Share, TriangleAlert } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { stateOf } from '../lib/data'
import type { Match } from '../lib/db'
import { platform, useInstall } from '../lib/install'
import { toast, useSession, useToasts } from '../lib/session'
import { api, ApiError, queueSync, resolveAside } from '../lib/sync'
import { Button, cx, Sheet } from './ui'

export function Toaster() {
  const list = useToasts((s) => s.list)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el?.showPopover) return
    // Re-opened each time so messages sit above any open sheet.
    if (el.matches(':popover-open')) el.hidePopover()
    if (list.length) el.showPopover()
  }, [list])
  return (
    <div ref={ref} popover="manual" role="status" className="pointer-events-none fixed inset-x-0 bottom-auto top-3 m-0 w-full bg-transparent px-4">
      <div className="mx-auto flex max-w-md flex-col gap-2">
        {list.map((t) => (
          <p key={t.id} className={cx('cut border bg-panel px-4 py-3 text-center font-semibold text-cream shadow-lg shadow-black',
            t.tone === 'bad' ? 'border-wicket' : t.tone === 'good' ? 'border-good' : 'border-gold')}>{t.text}</p>
        ))}
      </div>
    </div>
  )
}

export function LoginSheet() {
  const { loginOpen, loginDone, patch } = useSession()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  if (!loginOpen) return null
  const finish = (ok: boolean) => {
    patch({ loginOpen: false, loginDone: null, ...(ok ? { loggedIn: true } : {}) })
    setCode('')
    setError('')
    loginDone?.(ok)
    if (ok) queueSync()
  }
  return (
    <Sheet title="Group passcode" onClose={() => finish(false)}>
      <form onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        try {
          await api('/login', { method: 'POST', json: { passcode: code } })
          finish(true)
        } catch (err) {
          setError(err instanceof ApiError && err.status === 401 ? 'That passcode is not right.'
            : err instanceof ApiError && err.status === 429 ? 'Too many tries. Wait a few minutes.'
            : 'Could not check the passcode. Connect to the internet and try again.')
        } finally { setBusy(false) }
      }}>
        <label className="mb-2 block text-dim" htmlFor="passcode">Needed once on this device, to score or change anything.</label>
        <input id="passcode" type="password" autoComplete="current-password" autoFocus className="field" value={code} onChange={(e) => setCode(e.target.value)} />
        {error && <p role="alert" className="mt-2 font-semibold text-wicket">{error}</p>}
        <Button type="submit" disabled={!code || busy} className="mt-4 w-full">{busy ? 'Checking…' : 'Unlock'}</Button>
      </form>
    </Sheet>
  )
}

export function InstallButton({ className, tone = 'dark', short }: { className?: string; tone?: 'dark' | 'ghost'; short?: boolean }) {
  const { installed, install } = useInstall()
  if (installed) return null
  return (
    <Button tone={tone} className={className} onClick={() => void install()} aria-label="Install App">
      <Download aria-hidden size={20} />{short ? <span className="hidden sm:inline">Install App</span> : 'Install App'}
    </Button>
  )
}

export function InstallHelp() {
  const { help, setHelp } = useInstall()
  if (!help) return null
  const p = platform()
  const steps: [ReactNode, ReactNode][] =
    p === 'ios'
      ? [[<Share key="i" aria-hidden />, <>Tap the <b>Share</b> button in the browser bar.</>],
         [<Plus key="i" aria-hidden />, <>Scroll down and tap <b>Add to Home Screen</b>.</>],
         [<img key="i" src="/brand/cb-sm.webp" alt="" width={32} height={32} />, <>Tap <b>Add</b>. Choco Boyz is now on your Home Screen.</>]]
      : p === 'android'
        ? [[<b key="i" className="text-2xl">⋮</b>, <>Open the browser menu.</>],
           [<Download key="i" aria-hidden />, <>Tap <b>Install app</b> or <b>Add to Home screen</b>.</>]]
        : [[<MonitorSmartphone key="i" aria-hidden />, <>In Chrome or Edge, click the install icon at the right of the address bar.</>],
           [<Share key="i" aria-hidden />, <>In Safari on a Mac, choose <b>File → Add to Dock</b>.</>]]
  return (
    <Sheet title="Install Choco Boyz" onClose={() => setHelp(false)}>
      <ol className="space-y-3">
        {steps.map(([icon, text], i) => (
          <li key={i} className="cut flex items-center gap-4 border border-line bg-black p-3">
            <span className="cut-sm grid size-14 shrink-0 place-items-center bg-raise text-gold">{icon}</span>
            <span><span className="mr-1 font-bold text-gold">{i + 1}.</span>{text}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-dim">Once installed, it opens and keeps score without internet.</p>
    </Sheet>
  )
}

export function UpdateToast() {
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW()
  const { pathname } = useLocation()
  const [hidden, setHidden] = useState(false)
  // Never offered while scoring, so a stray tap cannot reload a live match.
  if (!need || hidden || pathname.startsWith('/score')) return null
  return (
    <div role="status" className="cut fixed inset-x-4 bottom-[calc(1rem+var(--tabbar))] z-50 mx-auto flex max-w-md items-center gap-2 border border-gold bg-panel p-3 shadow-lg shadow-black">
      <p className="flex-1 font-semibold">Update available</p>
      <Button tone="ghost" className="px-3" onClick={() => setHidden(true)}>Later</Button>
      <Button className="px-4" onClick={() => void updateServiceWorker(true)}>Update</Button>
    </div>
  )
}

export function SyncBadge({ saved = true }: { saved?: boolean }) {
  const s = useSession()
  const [icon, text, tone] = s.mode === 'local' ? [HardDrive, 'Local mode', 'text-dim']
    : !s.online ? [CloudOff, 'Offline', 'text-amber']
    : s.sync === 'error' ? [TriangleAlert, 'Not synced', 'text-amber']
    : s.sync === 'syncing' || !saved ? [CloudUpload, 'Syncing', 'text-gold'] : [CloudUpload, 'Saved', 'text-good']
  const Icon = icon
  return <span role="status" className={cx('inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold', tone)}><Icon size={15} aria-hidden />{text}</span>
}

export function Page({ title, back = '/', children, right }: { title: string; back?: string; children: ReactNode; right?: ReactNode }) {
  useEffect(() => { document.title = `${title} · Choco Boyz Cricket` }, [title])
  return (
    <div className="min-h-dvh pb-16">
      <header className="sticky top-0 z-30 border-b border-line bg-black pt-[env(safe-area-inset-top)]">
        <div className="wrap-x flex min-h-16 items-center gap-2">
          <Link to={back} aria-label="Back" className="cut-sm -ml-2 grid size-12 shrink-0 place-items-center text-gold"><ArrowLeft aria-hidden /></Link>
          <h1 className="title min-w-0 flex-1 truncate py-1 text-3xl">{title}</h1>
          {right ?? <SyncBadge />}
        </div>
      </header>
      <main className="wrap-x pt-5">{children}</main>
    </div>
  )
}

export function AsideNotice({ match }: { match: Match }) {
  const [open, setOpen] = useState(false)
  if (!match.aside) return null
  return <>
    <button type="button" onClick={() => setOpen(true)} className="cut mb-4 min-h-12 w-full border border-amber bg-pit px-4 py-2 text-left text-sm"><b className="block text-amber">Another phone took over</b>This phone had balls that were never sent. Tap to compare.</button>
    {open && <ConflictSheet match={match} onClose={() => setOpen(false)} />}
  </>
}

function ConflictSheet({ match, onClose }: { match: Match; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  if (!match.aside) return null
  const describe = (m: Parameters<typeof stateOf>[0]) => {
    const s = stateOf(m)
    return s.innings.map((i) => `${m.setup.teams[i.batting].name} ${i.runs}/${i.wickets} (${Math.floor(i.legalBalls / m.setup.rules.ballsPerOver)}.${i.legalBalls % m.setup.rules.ballsPerOver})`)
  }
  const choose = async (keep: 'mine' | 'theirs') => {
    setBusy(true)
    try {
      await resolveAside(match.id, keep)
      toast('Done. The other version is kept in Settings.', 'good')
      onClose()
    } catch { toast('Connect to the internet and try again', 'bad') } finally { setBusy(false) }
  }
  const card = (title: string, lines: string[], count: number, keep: 'mine' | 'theirs') => (
    <div className="cut border border-line bg-black p-4">
      <h3 className="mb-1 font-bold text-gold">{title}</h3>
      {lines.map((l, i) => <p key={i} className="num text-lg font-semibold">{l}</p>)}
      <p className="mb-3 text-sm text-dim">{count} scoring steps</p>
      <Button className="w-full" disabled={busy} onClick={() => void choose(keep)}>Keep this one</Button>
    </div>
  )
  return (
    <Sheet title="Two versions" onClose={onClose}>
      <p className="mb-4 text-cream">Another phone took over while this one still had unsent balls. Everyone sees the live version. The other one is saved, not deleted.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {card('Live version', describe(match), match.events.length, 'theirs')}
        {card('This phone', describe({ ...match.aside, id: `${match.id}-aside` }), match.aside.events.length, 'mine')}
      </div>
    </Sheet>
  )
}
