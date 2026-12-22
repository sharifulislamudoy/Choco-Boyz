import { AnimatePresence } from 'framer-motion'
import * as m from 'framer-motion/m'
import { ChevronLeft, ChevronRight, Heart, ImagePlus, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Button, buttonClass, Confirm, cx, Empty, Sheet } from '../components/ui'
import { formatDate, likedIds, likeMoment, useMatches, useMoments } from '../lib/data'
import { db, type Moment, uuid } from '../lib/db'
import { compressImage } from '../lib/image'
import { requireLogin, toast, useSession } from '../lib/session'
import { queueSync } from '../lib/sync'

function Like({ moment, big }: { moment: Moment; big?: boolean }) {
  const [liked, setLiked] = useState(() => likedIds().includes(moment.id))
  const [hearts, setHearts] = useState<number[]>([])
  return (
    <button type="button" aria-pressed={liked} aria-label={`${liked ? 'Liked' : 'Like'}, ${moment.likes} like${moment.likes === 1 ? '' : 's'}`}
      onClick={async (e) => {
        e.stopPropagation()
        if (liked) return
        setLiked(true)
        if (await likeMoment(moment.id)) {
          setHearts([1, 2, 3, 4, 5])
          navigator.vibrate?.(15)
          setTimeout(() => setHearts([]), 1000)
        }
      }}
      className={cx('relative inline-flex min-h-12 min-w-12 items-center justify-center gap-1.5 px-2 font-bold', big && 'text-lg')}>
      <Heart aria-hidden size={big ? 28 : 22} className={cx('transition-transform', liked ? 'scale-110 fill-wicket text-wicket' : 'text-cream')} />
      <span className="num">{moment.likes}</span>
      {hearts.map((i) => <Heart key={i} aria-hidden size={20} className="pointer-events-none absolute left-1/2 top-1 animate-[float-heart_.9s_ease-out_both] fill-wicket text-wicket" style={{ '--dx': `${(i - 3) * 16}px`, animationDelay: `${i * 50}ms` } as React.CSSProperties} />)}
    </button>
  )
}

function Upload({ files, onClose }: { files: File[]; onClose: () => void }) {
  const { matches } = useMatches()
  const [caption, setCaption] = useState('')
  const [matchId, setMatchId] = useState('')
  const [busy, setBusy] = useState(0)
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => { const u = files.map((f) => URL.createObjectURL(f)); setUrls(u); return () => u.forEach((x) => URL.revokeObjectURL(x)) }, [files])
  const save = async () => {
    if (!(await requireLogin())) return
    let done = 0
    for (const [i, f] of files.entries()) {
      setBusy(i + 1)
      try {
        const { data, width, height } = await compressImage(f, 1600)
        const now = Date.now() + i
        await db.moments.put({ id: uuid(), photo: data, width, height, caption: caption.trim(), matchId: matchId || null, createdAt: now, updatedAt: now, likes: 0, deleted: false, dirty: 1 })
        done++
      } catch (e) { toast(`${f.name}: ${(e as Error).message}`, 'bad') }
    }
    queueSync()
    if (done) toast(`${done} photo${done > 1 ? 's' : ''} added`, 'good')
    onClose()
  }
  return (
    <Sheet title={`Add ${files.length} photo${files.length > 1 ? 's' : ''}`} onClose={onClose}>
      <div className="mb-4 grid grid-cols-4 gap-2">{urls.map((u) => <img key={u} src={u} alt="" className="cut aspect-square w-full object-cover" />)}</div>
      <label className="mb-3 block"><span className="mb-1 block font-semibold">Caption <span className="font-normal text-dim">(optional)</span></span><input className="field" maxLength={140} value={caption} onChange={(e) => setCaption(e.target.value)} /></label>
      {matches.length > 0 && <label className="mb-4 block"><span className="mb-1 block font-semibold">Match <span className="font-normal text-dim">(optional)</span></span>
        <select className="field" value={matchId} onChange={(e) => setMatchId(e.target.value)}><option value="">No match</option>{matches.slice(0, 30).map((x) => <option key={x.id} value={x.id}>{x.setup.teams[0].name} v {x.setup.teams[1].name}, {formatDate(x.createdAt)}</option>)}</select></label>}
      <Button className="w-full" disabled={!!busy} onClick={() => void save()}>{busy ? `Adding ${busy} of ${files.length}…` : 'Add to moments'}</Button>
    </Sheet>
  )
}

function Viewer({ list, index, setIndex }: { list: Moment[]; index: number; setIndex: (i: number | null) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [dir, setDir] = useState(1)
  const [ask, setAsk] = useState(false)
  const item = list[index]
  const go = (d: number) => { const n = index + d; if (n >= 0 && n < list.length) { setDir(d); setIndex(n) } }
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal() }, [])
  if (!item) return null
  const nav = 'absolute top-1/2 z-10 hidden size-14 -translate-y-1/2 place-items-center bg-black/70 text-gold disabled:opacity-30 md:grid'
  return (
    <dialog ref={ref} aria-label="Photo" onCancel={(e) => { e.preventDefault(); setIndex(null) }} onKeyDown={(e) => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1) }}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col bg-black p-0 text-cream">
      <div className="flex items-center justify-between px-2 pt-[env(safe-area-inset-top)]"><span className="num px-2 text-dim">{index + 1} / {list.length}</span>
        <span className="flex"><button type="button" aria-label="Delete photo" className="grid size-12 place-items-center text-dim" onClick={async () => { if (await requireLogin()) setAsk(true) }}><Trash2 aria-hidden /></button>
          <button type="button" aria-label="Close" className="grid size-12 place-items-center" onClick={() => setIndex(null)}><X aria-hidden /></button></span></div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <button type="button" aria-label="Previous photo" disabled={index === 0} className={cx(nav, 'left-2')} onClick={() => go(-1)}><ChevronLeft aria-hidden /></button>
        <button type="button" aria-label="Next photo" disabled={index === list.length - 1} className={cx(nav, 'right-2')} onClick={() => go(1)}><ChevronRight aria-hidden /></button>
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <m.img key={item.id} src={item.photo} alt={item.caption || 'Match moment'} custom={dir} draggable={false}
            initial={{ x: dir * 300, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: dir * -300, opacity: 0 }} transition={{ duration: 0.22 }}
            drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.7}
            onDragEnd={(_, i) => { if (i.offset.x < -70 || i.velocity.x < -500) go(1); else if (i.offset.x > 70 || i.velocity.x > 500) go(-1) }}
            className="absolute inset-0 size-full touch-pan-y select-none object-contain" />
        </AnimatePresence>
      </div>
      <div className="flex items-center gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="min-w-0 flex-1"><p className="font-semibold">{item.caption}</p><p className="text-sm text-dim">{formatDate(item.createdAt)}{item.matchId && <> · <Link className="text-gold underline" to={`/match/${item.matchId}`}>See the match</Link></>}</p></div>
        <Like key={item.id} moment={item} big />
      </div>
      {ask && <Confirm title="Delete photo?" text="It will be removed for everyone." action="Delete" onClose={() => setAsk(false)} onConfirm={async () => {
        await db.moments.update(item.id, { deleted: true, dirty: 1, updatedAt: Date.now() })
        queueSync()
        setIndex(null)
      }} />}
    </dialog>
  )
}

export function Moments() {
  const { moments, loading } = useMoments()
  const [files, setFiles] = useState<File[]>([])
  const [open, setOpen] = useState<number | null>(null)
  const [limit, setLimit] = useState(12)
  const shared = useSession((s) => s.mode === 'shared')
  const noPhotoServer = useSession((s) => s.mode === 'shared' && !s.photos)
  const add = (tone: 'gold' | 'dark') => (
    <label className={cx(buttonClass(tone), 'focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-bright')}><ImagePlus aria-hidden size={20} />Add photos
      <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { setFiles([...(e.target.files ?? [])].slice(0, 20)); e.target.value = '' }} /></label>
  )
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3"><h2 className="title text-5xl md:text-7xl">Match moments</h2>{moments.length > 0 && add('dark')}</div>
      {noPhotoServer && moments.length > 0 && <p className="mb-4 text-sm text-amber">Photo sharing is not set up yet, so new photos stay on this device.</p>}
      {!loading && !moments.length && <Empty title="No photos yet" action={add('gold')}>The catches, the sixes, the dropped sitters. Put Friday’s photos here.</Empty>}
      <ul className="columns-2 gap-2.5 md:columns-3 lg:columns-4">
        {moments.slice(0, limit).map((x, i) => (
          <m.li key={x.id} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '0px 0px -40px' }} className="cut mb-2.5 break-inside-avoid overflow-hidden border border-line bg-pit">
            <button type="button" className="block w-full" aria-label={`Open photo${x.caption ? `: ${x.caption}` : ''}`} onClick={() => setOpen(i)}><img src={x.photo} alt={`${x.caption || 'Match moment'}, Choco Boyz cricket, ${formatDate(x.createdAt)}`} width={x.width} height={x.height} loading="lazy" className="h-auto w-full" /></button>
            <div className="flex items-center justify-between gap-1 pl-3"><p className="min-w-0 flex-1 truncate text-sm">{x.caption || <span className="text-dim">{formatDate(x.createdAt)}</span>}</p><Like moment={x} /></div>
          </m.li>
        ))}
      </ul>
      {moments.length > limit && <div className="mt-4 text-center"><Button tone="dark" onClick={() => setLimit(limit + 12)}>Show more</Button></div>}
      {shared && moments.length > 0 && <p className="mt-4 text-center"><a href="/photos" className="inline-flex min-h-12 items-center font-bold text-gold underline underline-offset-4">All Choco Boyz photos</a></p>}
      {files.length > 0 && <Upload files={files} onClose={() => setFiles([])} />}
      {open !== null && <Viewer list={moments} index={Math.min(open, moments.length - 1)} setIndex={setOpen} />}
    </>
  )
}
