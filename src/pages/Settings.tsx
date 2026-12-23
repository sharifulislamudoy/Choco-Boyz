import { Download, RefreshCw, Upload } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import { HowPoints } from '../landing/Rankings'
import { PlayerImport } from '../components/PlayerImport'
import { InstallButton, Page } from '../components/shell'
import { Button, buttonClass, cx, Toggle } from '../components/ui'
import { exportBackup, importBackup } from '../lib/backup'
import { formatDate, stateOf, usePlayers } from '../lib/data'
import { db } from '../lib/db'
import { clearDemo, loadDemo } from '../lib/demo'
import { requireLogin, toast, usePrefs, useSession } from '../lib/session'
import { api, syncNow } from '../lib/sync'

function Block({ title, children }: { title: string; children: ReactNode }) {
  return <section className="cut mb-4 border border-line bg-pit p-4"><h2 className="title mb-2 text-2xl text-gold">{title}</h2>{children}</section>
}

export default function Settings() {
  const prefs = usePrefs()
  const session = useSession()
  const people = usePlayers()
  const [points, setPoints] = useState(false)
  const [busy, setBusy] = useState(false)
  const info = useLiveQuery(async () => ({
    demo: (await db.players.filter((p) => !!p.demo).count()) > 0,
    copies: await db.copies.orderBy('id').toArray(),
    waiting: (await db.matches.where('dirty').equals(1).count()) + (await db.players.where('dirty').equals(1).count()) + (await db.moments.where('dirty').equals(1).count()),
  }))
  const archived = people.all.filter((p) => p.archived && !p.deleted)
  const local = session.mode === 'local'
  return (
    <Page title="Settings">
      <div className="mx-auto max-w-2xl">
        <Block title="Sound and vibration"><Toggle label="Sound" checked={prefs.sound} onChange={(sound) => prefs.set({ sound })} /><Toggle label="Vibration" hint="On phones that support it" checked={prefs.vibrate} onChange={(vibrate) => prefs.set({ vibrate })} /></Block>
        <Block title="Sharing">
          {local ? <p className="text-dim">Local mode: everything is kept on this device only. The setup guide in the README connects the shared group database.</p> : <>
            <p className="mb-3 text-dim">{session.loggedIn ? 'This device can score and make changes.' : 'This device can view and like. Enter the passcode to score.'}{!!info?.waiting && session.loggedIn && ` ${info.waiting} change${info.waiting > 1 ? 's' : ''} waiting to be sent.`}</p>
            <div className="flex flex-wrap gap-2">
              {session.loggedIn ? <Button tone="ghost" onClick={async () => { try { await api('/logout', { method: 'POST' }); session.patch({ loggedIn: false }) } catch { toast('Connect to the internet and try again', 'bad') } }}>Log out</Button> : <Button onClick={() => void requireLogin()}>Enter passcode</Button>}
              <Button tone="dark" onClick={() => void syncNow()} disabled={session.sync === 'syncing'}><RefreshCw aria-hidden size={18} />Sync now</Button>
            </div></>}
        </Block>
        <Block title="Players"><p className="mb-3 text-dim">Add or update the whole squad from an Excel file. You see every change before it is saved.</p><PlayerImport /></Block>
        <Block title="Backup">
          <p className="mb-3 text-dim">One file with every player, match and photo on this device.</p>
          <div className="flex flex-wrap gap-2">
            <Button tone="dark" onClick={() => void exportBackup()}><Download aria-hidden size={18} />Export</Button>
            <label className={cx(buttonClass('dark'), 'focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-bright')}><Upload aria-hidden size={18} />Import
              <input type="file" accept="application/json,.json" className="sr-only" onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f || !(await requireLogin())) return
                try { const n = await importBackup(f); toast(n ? `${n} items imported` : 'Everything in this backup is already here', 'good') } catch (err) { toast((err as Error).message, 'bad') }
              }} /></label>
          </div>
        </Block>
        <Block title="Rankings"><Button tone="dark" onClick={() => setPoints(true)}>How points work</Button></Block>
        <Block title="Demo data">
          <p className="mb-3 text-dim">Pretend players and matches to look around with. They stay on this device and are never shared.</p>
          {info?.demo ? <Button tone="ghost" onClick={async () => { await clearDemo(); toast('Demo data removed', 'good') }}>Remove demo data</Button>
            : <Button tone="dark" disabled={busy} onClick={async () => { setBusy(true); try { await loadDemo(); toast('Demo data loaded', 'good') } finally { setBusy(false) } }}>Load demo data</Button>}
        </Block>
        {archived.length > 0 && <Block title="Archived players"><ul>{archived.map((p) => <li key={p.id}><Link className="flex min-h-12 items-center font-semibold underline underline-offset-4" to={`/players/${p.id}`}>{p.name}</Link></li>)}</ul></Block>}
        {!!info?.copies.length && <Block title="Saved copies"><p className="mb-2 text-dim">Versions set aside when two devices scored the same match. They are included in Export.</p>
          <ul className="divide-y divide-line">{info.copies.map((c) => <li key={c.id} className="py-2"><b>{c.match.setup.teams.map((t) => t.name).join(' v ')}</b><span className="num block text-sm text-dim">{formatDate(c.savedAt)} · {stateOf({ ...c.match, id: c.id }).innings.map((i) => `${i.runs}/${i.wickets}`).join(', ')}</span></li>)}</ul></Block>}
        <InstallButton className="w-full" />
      </div>
      {points && <HowPoints onClose={() => setPoints(false)} />}
    </Page>
  )
}
