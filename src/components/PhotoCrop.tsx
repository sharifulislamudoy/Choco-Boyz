import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import { compressImage } from '../lib/image'
import { toast } from '../lib/session'
import { Button, Sheet } from './ui'

const MAX = 8
interface View { x: number; y: number; zoom: number }
interface Size { w: number; h: number }

/** Keeps the square inside the picture; x and y are the centre of the square in picture pixels. */
function fit(v: View, { w, h }: Size): View {
  const zoom = Math.min(MAX, Math.max(1, v.zoom))
  const half = Math.min(w, h) / zoom / 2
  return { zoom, x: Math.min(w - half, Math.max(half, v.x)), y: Math.min(h - half, Math.max(half, v.y)) }
}

/** Move and zoom a picture, so that even a screenshot of a profile gives a good player photo. */
export function PhotoCrop({ file, onClose, onDone }: { file: Blob; onClose: () => void; onDone: (photo: string) => void }) {
  const [src, setSrc] = useState('')
  const [size, setSize] = useState<Size | null>(null)
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 })
  const [busy, setBusy] = useState(false)
  const fingers = useRef(new Map<number, { x: number; y: number }>())

  useEffect(() => {
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const side = size ? Math.min(size.w, size.h) / view.zoom : 1
  const change = (f: (v: View) => View) => { if (size) setView((v) => fit(f(v), size)) }

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const all = fingers.current
    const old = all.get(e.pointerId)
    if (!old || !size) return
    const now = { x: e.clientX, y: e.clientY }
    const other = [...all].find(([id]) => id !== e.pointerId)?.[1]
    const box = e.currentTarget.clientWidth
    // With two fingers each one carries half of the movement.
    const share = other ? 0.5 : 1
    const spread = other ? Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(old.x - other.x, old.y - other.y)) : 1
    all.set(e.pointerId, now)
    change((v) => {
      const px = Math.min(size.w, size.h) / v.zoom / box
      return { zoom: v.zoom * spread, x: v.x - (now.x - old.x) * px * share, y: v.y - (now.y - old.y) * px * share }
    })
  }
  const lift = (e: PointerEvent) => fingers.current.delete(e.pointerId)
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!step) return
    e.preventDefault()
    change((v) => ({ ...v, x: v.x + step[0]! * side * 0.05, y: v.y + step[1]! * side * 0.05 }))
  }

  return (
    <Sheet title="Fit the photo" onClose={onClose}>
      <p className="mb-3 text-dim">Drag to move, pinch or slide to zoom. Keep the face inside the frame.</p>
      <div role="group" aria-label="Photo position, use the arrow keys to move" tabIndex={0} onKeyDown={keys}
        className="relative mx-auto aspect-square w-full max-w-80 cursor-grab touch-none select-none overflow-hidden bg-black active:cursor-grabbing"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }}
        onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}>
        {src && <img src={src} alt="" draggable={false} data-testid="crop"
          onLoad={(e) => { const s = { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight }; setSize(s); setView(fit({ x: s.w / 2, y: s.h / 2, zoom: 1 }, s)) }}
          onError={() => { toast('This file is not a photo we can read', 'bad'); onClose() }}
          className="pointer-events-none absolute max-w-none"
          style={size ? { width: `${(size.w / side) * 100}%`, height: `${(size.h / side) * 100}%`, left: `${(0.5 - view.x / side) * 100}%`, top: `${(0.5 - view.y / side) * 100}%` } : { opacity: 0 }} />}
        {/* The same hexagon as on the squad cards */}
        <svg aria-hidden viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 size-full">
          <path fillRule="evenodd" d="M0 0H100V100H0Z M50 0L94.6 25V75L50 100L5.4 75V25Z" fill="rgba(0,0,0,.68)" />
          <path d="M50 .5L94.2 25.2V74.8L50 99.5L5.8 74.8V25.2Z" fill="none" stroke="var(--color-gold)" strokeWidth=".8" />
        </svg>
      </div>
      <label className="my-4 flex min-h-12 items-center gap-3 font-semibold">Zoom
        <input type="range" min={0} max={1} step={0.005} className="h-12 min-w-0 flex-1 accent-bright" value={Math.log(view.zoom) / Math.log(MAX)} onChange={(e) => { const zoom = MAX ** Number(e.target.value); change((v) => ({ ...v, zoom })) }} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Button tone="ghost" onClick={onClose}>Cancel</Button>
        <Button disabled={!size || busy} onClick={async () => {
          setBusy(true)
          try {
            onDone((await compressImage(file, 480, { x: view.x - side / 2, y: view.y - side / 2, w: side, h: side })).data)
          } catch (err) { toast((err as Error).message, 'bad'); setBusy(false) }
        }}>Use photo</Button>
      </div>
    </Sheet>
  )
}
