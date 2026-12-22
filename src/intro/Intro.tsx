import { useEffect, useRef, useState } from 'react'
import { cx } from '../components/ui'
import { type Art, drawIntro, END, HIT, loadArt, OPEN } from './scene'
import { introDone, playsIntro } from './state'

// Fetched together with the app, not after it.
const art = playsIntro ? loadArt().catch(() => null) : null
const wait = (ms: number) => new Promise<null>((r) => { setTimeout(() => r(null), ms) })

export function Intro() {
  const [on, setOn] = useState(playsIntro)
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const skip = useRef(() => {})

  useEffect(() => {
    const el = canvas.current
    const c = el?.getContext('2d')
    if (!on || !el || !c) return
    const end = () => { introDone(); setOn(false) }
    let t = 0
    let last = 0
    let raf = 0
    let film: Art | null = null
    let gone = false
    let w = 0
    let h = 0
    let dpr = Math.min(devicePixelRatio || 1, 1.75)
    let slow = 0
    const size = () => {
      w = el.clientWidth
      h = el.clientHeight
      el.width = Math.round(w * dpr)
      el.height = Math.round(h * dpr)
      c.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const frame = (now: number) => {
      // A slow frame slows the film instead of cutting a piece out of it.
      if (last) t += Math.min(0.05, (now - last) / 1000)
      // Phones that cannot keep up get a softer picture rather than a jerky one.
      if (last && now - last > 28) slow++
      if (slow >= 3 && dpr > 0.7) { slow = 0; dpr = Math.max(0.7, dpr * 0.7); size() }
      last = now
      if (t >= END || !film) return end()
      if (t >= OPEN) setOpen(true)
      drawIntro(c, film, w, h, t)
      raf = requestAnimationFrame(frame)
    }
    // Tapping goes straight to the hit, so the page still opens with the blast.
    skip.current = () => { if (film) t = Math.max(t, HIT); else end() }
    size()
    addEventListener('resize', size)
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') skip.current() }
    addEventListener('keydown', key)
    document.documentElement.style.overflow = 'hidden'
    // On a slow connection the page matters more than the film.
    void Promise.race([art, wait(3000)]).then((x) => {
      if (gone) return
      if (!x) return end()
      film = x
      setPlaying(true)
      raf = requestAnimationFrame(frame)
    })
    return () => {
      cancelAnimationFrame(raf)
      gone = true
      removeEventListener('resize', size)
      removeEventListener('keydown', key)
      document.documentElement.style.overflow = ''
    }
  }, [on])

  if (!on) return null
  return (
    <div data-testid="intro" className={cx('fixed inset-0 z-100', !playing && 'grid place-items-center bg-black', open && 'pointer-events-none')} onClick={() => skip.current()}>
      {!playing && <img src="/brand/cb.webp" alt="Loading" width={96} height={96} className="animate-[pulse-op_1.2s_infinite]" />}
      <canvas ref={canvas} aria-hidden className="absolute inset-0 size-full" />
      {!open && <button type="button" className="cut-sm absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 min-h-12 border border-gold/60 bg-black/70 px-5 font-bold text-cream">Skip</button>}
    </div>
  )
}
