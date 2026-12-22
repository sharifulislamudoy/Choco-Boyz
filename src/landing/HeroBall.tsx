import { Component, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from 'react'
import { cx } from '../components/ui'
import { afterIntro } from '../intro/state'

const Ball3D = lazy(() => import('./Ball3D'))

/** Only phones and laptops with a real GPU get the 3D ball; everyone else keeps the picture. */
function canRender3D() {
  const nav = navigator as { deviceMemory?: number; connection?: { saveData?: boolean } }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || nav.connection?.saveData) return false
  if ((nav.deviceMemory ?? 8) < 3 || navigator.hardwareConcurrency < 4) return false
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return !/swiftshader|llvmpipe|software/i.test(name)
  } catch { return false }
}

class Safe extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  render() { return this.state.bad ? null : this.props.children }
}

export function HeroBall() {
  const box = useRef<HTMLDivElement>(null)
  const [on, setOn] = useState(false)
  const [ready, setReady] = useState(false)
  const [seen, setSeen] = useState(true)
  useEffect(() => {
    let idle = 0
    const later = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 600))
    let gone = false
    const start = () => void afterIntro.then(() => { if (gone) return; idle = later(() => { if (canRender3D()) setOn(true) }) })
    if (document.readyState === 'complete') start()
    else addEventListener('load', start, { once: true })
    const io = new IntersectionObserver(([e]) => setSeen(!!e?.isIntersecting))
    if (box.current) io.observe(box.current)
    return () => { gone = true; removeEventListener('load', start); (window.cancelIdleCallback ?? clearTimeout)(idle); io.disconnect() }
  }, [])
  return (
    <div ref={box} className="relative aspect-square w-full" aria-hidden>
      <img src="/brand/ball.webp" alt="" width={720} height={720} fetchPriority="high" className={cx('absolute inset-0 size-full transition-opacity duration-500', ready && 'opacity-0')} />
      {on && <Safe><Suspense fallback={null}><div className={cx('absolute inset-0 transition-opacity duration-500', !ready && 'opacity-0')}><Ball3D active={seen} onReady={() => setReady(true)} /></div></Suspense></Safe>}
    </div>
  )
}
