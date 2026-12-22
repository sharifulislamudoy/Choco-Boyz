import { useEffect, useRef, useState } from 'react'
import type { Highlight } from '../engine'
import { celebrate } from '../lib/feedback'

const LOOK: Record<Highlight, { text: string; color: string }> = {
  four: { text: 'Four', color: '#2ed3ff' }, six: { text: 'Six', color: '#b26bff' }, wicket: { text: 'Wicket', color: '#ff3b3b' },
  fifty: { text: 'Fifty', color: '#ffd60a' }, hat_trick: { text: 'Hat-trick', color: '#ff9f0a' },
}

/** Shown in the top layer but never receives taps, so the next ball can be scored straight through it. */
export function Burst({ hit }: { hit: { kind: Highlight; eventId: string } | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const [live, setLive] = useState(hit)
  useEffect(() => {
    if (!hit) return
    setLive(hit)
    celebrate(hit.kind)
    const t = setTimeout(() => setLive(null), 1150)
    return () => clearTimeout(t)
  }, [hit])
  useEffect(() => {
    const el = ref.current
    if (!live || !el?.showPopover) return
    if (el.matches(':popover-open')) el.hidePopover()
    el.showPopover()
  }, [live])
  if (!live) return null
  const { text, color } = LOOK[live.kind]
  return (
    <div ref={ref} popover="manual" aria-hidden key={live.eventId} data-burst className="pointer-events-none fixed inset-0 m-0 grid size-full max-h-none max-w-none place-items-center overflow-hidden border-0 bg-transparent">
      <div className="absolute inset-0 animate-[wash_1.1s_ease-out_both]" style={{ background: `radial-gradient(circle, ${color} 0%, transparent 65%)` }} />
      {Array.from({ length: 18 }, (_, i) => (
        <span key={i} className="absolute h-[24vmin] w-[1.6vmin] animate-[ray_1s_ease-out_both]" style={{ '--a': `${i * 20}deg`, background: i % 2 ? color : '#f5c542', clipPath: 'polygon(50% 0,100% 100%,0 100%)' } as React.CSSProperties} />
      ))}
      <p className="title relative animate-[burst-in_1.1s_ease-out_both] text-[min(30vw,15rem)] leading-none" style={{ color, WebkitTextStroke: '0.02em #000', paintOrder: 'stroke fill', filter: 'drop-shadow(0 6px 0 #000)' }}>{text}</p>
    </div>
  )
}
