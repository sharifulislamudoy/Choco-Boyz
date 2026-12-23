import { Camera, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { usePlayers, savePlayer } from '../lib/data'
import { type Player, type Role, uuid } from '../lib/db'
import { ROLES, STYLES } from '../lib/playerSheet'
import { requireLogin, toast } from '../lib/session'
import { PlayerImport } from './PlayerImport'
import { PhotoCrop } from './PhotoCrop'
import { Avatar, Button, Sheet } from './ui'

export function PlayerForm({ player, onClose, onSaved }: { player?: Player; onClose: () => void; onSaved?: (id: string) => void }) {
  const { all } = usePlayers()
  const [f, setF] = useState({
    name: player?.name ?? '', nickname: player?.nickname ?? '', jersey: player?.jersey ?? '', photo: player?.photo ?? null,
    role: player?.role ?? ('All-rounder' as Role), batting: player?.batting ?? ('Right' as const), bowling: player?.bowling ?? STYLES[1]!,
  })
  const [file, setFile] = useState<Blob | null>(null)
  const patch = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const name = f.name.trim().replace(/\s+/g, ' ')
  const twin = all.find((p) => !p.deleted && p.id !== player?.id && p.name.toLowerCase() === name.toLowerCase())

  return (<>
    <Sheet title={player ? 'Edit player' : 'New player'} onClose={onClose}>
      {!player && <div className="mb-4"><PlayerImport onDone={onClose} />
        <p className="mt-4 flex items-center gap-3 text-sm text-dim before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">or add one player</p></div>}
      <form className="space-y-4" onPaste={(e) => {
        const image = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'))
        if (image) { e.preventDefault(); setFile(image) }
      }} onSubmit={async (e) => {
        e.preventDefault()
        if (!name || !(await requireLogin())) return
        const id = player?.id ?? uuid()
        await savePlayer({ archived: false, deleted: false, ...player, ...f, id, name, nickname: f.nickname.trim(), jersey: f.jersey.trim() })
        toast(player ? 'Player updated' : `${name} added`, 'good')
        onSaved?.(id)
        onClose()
      }}>
        <div className="flex items-center gap-4">
          <Avatar player={{ name: name || '?', photo: f.photo }} size={84} />
          <div className="flex flex-wrap gap-2">
            <label className="cut inline-flex min-h-12 items-center gap-2 border border-gold-lo px-4 font-bold focus-within:outline-3 focus-within:outline-bright">
              <Camera aria-hidden size={20} /> {f.photo ? 'Change photo' : 'Add photo'}
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => {
                setFile(e.target.files?.[0] ?? null)
                e.target.value = '' // so that the same photo can be chosen again
              }} />
            </label>
            {f.photo && <Button tone="ghost" className="px-3" aria-label="Remove photo" onClick={() => patch({ photo: null })}><Trash2 aria-hidden size={20} /></Button>}
          </div>
        </div>
        <label className="block"><span className="mb-1 block font-semibold">Name</span>
          <input className="field" required maxLength={40} value={f.name} onChange={(e) => patch({ name: e.target.value })} autoComplete="off" autoFocus={!player} />
        </label>
        {twin && <p role="alert" className="text-sm font-semibold text-amber">There is already a player called {twin.name}{twin.archived ? ' (archived)' : ''}. Add a nickname to tell them apart.</p>}
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <label><span className="mb-1 block font-semibold">Nickname</span><input className="field" maxLength={20} value={f.nickname} onChange={(e) => patch({ nickname: e.target.value })} autoComplete="off" /></label>
          <label><span className="mb-1 block font-semibold">Jersey</span><input className="field" inputMode="numeric" maxLength={3} value={f.jersey} onChange={(e) => patch({ jersey: e.target.value.replace(/\D/g, '') })} /></label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label><span className="mb-1 block font-semibold">Role</span><select className="field" value={f.role} onChange={(e) => patch({ role: e.target.value as Role })}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
          <label><span className="mb-1 block font-semibold">Bats</span><select className="field" value={f.batting} onChange={(e) => patch({ batting: e.target.value as 'Right' | 'Left' })}><option value="Right">Right hand</option><option value="Left">Left hand</option></select></label>
        </div>
        <label className="block"><span className="mb-1 block font-semibold">Bowls</span><select className="field" value={f.bowling} onChange={(e) => patch({ bowling: e.target.value })}>{STYLES.map((r) => <option key={r}>{r}</option>)}</select></label>
        <Button type="submit" disabled={!name} className="w-full">Save player</Button>
      </form>
    </Sheet>
    {file && <PhotoCrop file={file} onClose={() => setFile(null)} onDone={(photo) => { patch({ photo }); setFile(null) }} />}
  </>)
}
