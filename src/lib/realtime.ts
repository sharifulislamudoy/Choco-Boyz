import { useSession } from './session'
import { applyLive, type LiveMessage, queueSync } from './sync'

/**
 * Keeps one connection to the live server open, so that every ball arrives the moment it is scored. The server only
 * passes changes on: whenever the connection was away, a normal sync fetches what was missed.
 */
export function startRealtime() {
  const { patch } = useSession.getState()
  let socket: WebSocket | null = null
  let tries = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let beat: ReturnType<typeof setInterval> | undefined
  let heard = 0
  // One after another, because each change builds on the previous one.
  let queue = Promise.resolve()

  const wanted = () => { const s = useSession.getState(); return s.mode === 'shared' && s.online && document.visibilityState === 'visible' ? s.live : null }

  function drop() {
    clearInterval(beat)
    const old = socket
    socket = null
    if (old) { old.onopen = old.onmessage = old.onclose = null; old.close() }
    if (useSession.getState().realtime) patch({ realtime: false })
  }
  function later() {
    clearTimeout(retry)
    retry = setTimeout(connect, Math.min(30_000, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6))
  }
  function connect() {
    clearTimeout(retry)
    const url = wanted()
    if (!url || socket) return
    try { socket = new WebSocket(url) } catch { return later() }
    const mine = socket
    heard = Date.now()
    beat = setInterval(() => {
      // A phone that changed networks can hold a dead connection without being told.
      if (Date.now() - heard > 45_000) { drop(); later() } else if (mine.readyState === WebSocket.OPEN) mine.send('ping')
    }, 20_000)
    mine.onopen = () => { tries = 0; patch({ realtime: true }); queueSync(0) }
    mine.onmessage = (e) => {
      heard = Date.now()
      if (e.data === 'pong') return
      queue = queue.then(() => applyLive(JSON.parse(String(e.data)) as LiveMessage)).catch((err) => { console.error('Live update failed', err); queueSync() })
    }
    mine.onclose = () => { drop(); later() }
  }

  let was: string | null = null
  const check = () => {
    const url = wanted()
    if (url === was) return
    was = url
    // Hidden pages keep their connection; it is only renewed for a new address or after being offline.
    if (url) { tries = 0; drop(); connect() } else if (!useSession.getState().online || useSession.getState().mode !== 'shared') drop()
  }
  useSession.subscribe(check)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (socket && Date.now() - heard < 45_000 && socket.readyState <= WebSocket.OPEN) return
    drop()
    tries = 0
    connect()
  })
  check()
}
