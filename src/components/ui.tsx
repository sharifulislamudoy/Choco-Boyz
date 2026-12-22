import { X } from 'lucide-react'
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef } from 'react'
import type { Player } from '../lib/db'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type Tone = 'gold' | 'dark' | 'ghost' | 'danger'
export const buttonClass = (tone: Tone = 'gold', extra = '') =>
  cx(
    'cut inline-flex min-h-12 items-center justify-center gap-2 px-5 text-center font-bold transition-transform active:scale-[0.97] disabled:opacity-45 disabled:active:scale-100',
    tone === 'gold' && 'bg-bright text-black',
    tone === 'dark' && 'border border-gold-lo bg-panel text-cream',
    tone === 'ghost' && 'border border-line bg-transparent text-cream',
    tone === 'danger' && 'bg-wicket text-black',
    extra,
  )

export function Button({ tone = 'gold', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return <button type="button" {...p} className={buttonClass(tone, className)} />
}

/** Bottom sheet on phones, centred dialog on larger screens. Uses the native dialog for focus and Escape. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
    return () => d?.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet"
      style={wide ? { maxWidth: '46rem' } : undefined}
      aria-labelledby={id}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="p-4 pb-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={id} className="title text-3xl text-gold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="cut-sm grid size-12 shrink-0 place-items-center text-dim hover:text-cream">
            <X aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Confirm({ title, text, action, onConfirm, onClose, danger = true }: {
  title: string; text: string; action: string; onConfirm: () => void; onClose: () => void; danger?: boolean
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="mb-5 text-cream">{text}</p>
      <div className="grid grid-cols-2 gap-3">
        <Button tone="ghost" onClick={onClose}>Cancel</Button>
        <Button tone={danger ? 'danger' : 'gold'} onClick={() => { onConfirm(); onClose() }}>{action}</Button>
      </div>
    </Sheet>
  )
}

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => [...w][0] ?? '').join('').toUpperCase() || '?'

/** Hexagon portrait, after the frame of the cricket logo. */
export function Avatar({ player, size = 48, metal = 'gold-metal' }: { player?: Pick<Player, 'name' | 'photo'>; size?: number; metal?: string }) {
  const edge = Math.max(2, Math.round(size / 22))
  return (
    <span className={cx('hex relative inline-block shrink-0', metal)} style={{ width: size, height: size * 1.12 }} aria-hidden>
      <span className="hex absolute grid place-items-center overflow-hidden bg-raise" style={{ inset: edge }}>
        {player?.photo
          ? <img src={player.photo} alt="" loading="lazy" className="size-full object-cover" />
          : <span className="title text-gold" style={{ fontSize: size * 0.4 }}>{initials(player?.name ?? '?')}</span>}
      </span>
    </span>
  )
}

export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="cut flex flex-col items-center gap-3 border border-dashed border-gold-lo/60 bg-pit px-6 py-12 text-center">
      <img src="/brand/hex-sm.webp" width={72} height={80} alt="" className="opacity-80 mix-blend-lighten" />
      <h3 className="title text-3xl text-gold">{title}</h3>
      <p className="max-w-md text-dim">{children}</p>
      {action}
    </div>
  )
}

export function Tabs<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return (
    <div role="group" aria-label={label} className="cut-sm flex w-full gap-1 border border-line bg-black p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}
          className={cx('cut-sm min-h-12 min-w-0 flex-1 px-1.5 text-sm font-bold', v === value ? 'bg-gold text-black' : 'text-dim hover:text-cream')}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex min-h-12 w-full items-center justify-between gap-4 py-2 text-left">
      <span><span className="block font-semibold">{label}</span>{hint && <span className="block text-sm text-dim">{hint}</span>}</span>
      <span className={cx('relative h-7 w-12 shrink-0 rounded-full border transition-colors', checked ? 'border-bright bg-bright' : 'border-steel bg-black')}>
        <span className={cx('absolute left-0.5 top-0.5 size-5.5 rounded-full transition-transform', checked ? 'translate-x-5 bg-black' : 'bg-silver')} />
      </span>
    </button>
  )
}

export function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const b = 'cut-sm grid size-12 place-items-center border border-line bg-black text-2xl font-bold text-gold disabled:opacity-40'
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 py-1">
      <span className="font-semibold">{label}</span>
      <span className="flex items-center gap-2">
        <button type="button" className={b} aria-label={`${label}: less`} disabled={value <= min} onClick={() => onChange(value - 1)}>−</button>
        <output className="title w-10 text-center text-3xl" aria-label={label}>{value}</output>
        <button type="button" className={b} aria-label={`${label}: more`} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      </span>
    </div>
  )
}
