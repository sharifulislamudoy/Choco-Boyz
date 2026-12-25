import { dismissalText, formatOvers, matchLines, type MatchState } from '../engine'
import { formatDate } from './data'
import type { Match } from './db'
import { toast } from './session'

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })

export async function drawScorecard(match: Match, s: MatchState, name: (id: string) => string): Promise<Blob> {
  const W = 1080
  const innings = s.innings.filter((i) => !i.superOver)
  const rows = innings.map((i) => Math.max(1, Math.min(4, i.batters.length)))
  const H = 610 + rows.reduce((t, r) => t + 250 + Math.max(r, 3) * 50, 0)
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const display = '"Big Shoulders Variable", Impact, sans-serif'
  const body = '"Archivo Variable", system-ui, sans-serif'
  await Promise.all([document.fonts.load(`850 60px ${display}`), document.fonts.load(`700 30px ${body}`), document.fonts.load(`500 30px ${body}`)])
  const [cb, hex] = await Promise.all([load('/brand/cb.webp'), load('/brand/hex.webp')])
  const gold = g.createLinearGradient(0, 0, W, H)
  gold.addColorStop(0, '#fff1b8'); gold.addColorStop(0.35, '#f5c542'); gold.addColorStop(0.75, '#b8862b'); gold.addColorStop(1, '#7a5518')
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  g.globalAlpha = 0.12
  g.drawImage(hex, W / 2 - 420, H / 2 - 467, 840, 935)
  g.globalAlpha = 1
  g.strokeStyle = gold
  g.lineWidth = 8
  const k = 46
  g.beginPath()
  g.moveTo(20 + k, 20); g.lineTo(W - 20 - k, 20); g.lineTo(W - 20, 20 + k); g.lineTo(W - 20, H - 20 - k); g.lineTo(W - 20 - k, H - 20); g.lineTo(20 + k, H - 20); g.lineTo(20, H - 20 - k); g.lineTo(20, 20 + k)
  g.closePath()
  g.stroke()

  const text = (t: string, x: number, y: number, o: { size: number; color?: string | CanvasGradient; font?: string; weight?: number; align?: CanvasTextAlign; max?: number }) => {
    g.textAlign = o.align ?? 'left'
    g.fillStyle = o.color ?? '#fff8e1'
    let size = o.size
    const set = () => { g.font = `${o.weight ?? 600} ${size}px ${o.font ?? body}` }
    set()
    while (o.max && g.measureText(t).width > o.max && size > 16) { size -= 2; set() }
    g.fillText(t, x, y)
  }
  const title = { font: display, weight: 850 }
  g.drawImage(cb, 60, 60, 170, 170)
  text('CHOCO BOYZ', 260, 145, { size: 84, color: gold, ...title })
  text(`${formatDate(match.createdAt)}  ·  ${s.setup.rules.overs} over${s.setup.rules.overs > 1 ? 's' : ''}`, 262, 200, { size: 34, color: '#b9ae93' })
  text((s.result?.text ?? 'Match in progress').toUpperCase(), W / 2, 330, { size: 78, align: 'center', color: '#ffd60a', max: W - 130, ...title })

  let y = 390
  for (const inn of innings) {
    const n = Math.max(3, Math.max(1, Math.min(4, inn.batters.length)))
    const team = s.setup.teams[inn.batting]
    g.fillStyle = '#17130b'
    g.fillRect(60, y, W - 120, 190 + n * 50)
    g.fillStyle = team.color
    g.fillRect(60, y, W - 120, 8)
    text(team.name.toUpperCase(), 90, y + 82, { size: 60, max: 540, ...title })
    text(`${inn.runs}/${inn.wickets}`, W - 90, y + 84, { size: 76, align: 'right', color: '#ffd60a', ...title })
    text(`${formatOvers(inn.legalBalls, s.setup.rules.ballsPerOver)} overs`, W - 90, y + 124, { size: 28, align: 'right', color: '#b9ae93' })
    const bat = [...inn.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls).slice(0, 4)
    const bowl = [...inn.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs).slice(0, 4)
    bat.forEach((b, i) => {
      text(name(b.id), 90, y + 180 + i * 50, { size: 32, weight: 700, max: 290 })
      text(`${b.runs}${dismissalText(b, name) === 'not out' ? '*' : ''} (${b.balls})`, 530, y + 180 + i * 50, { size: 32, align: 'right', color: '#f5c542', weight: 700 })
    })
    bowl.forEach((b, i) => {
      text(name(b.id), 590, y + 180 + i * 50, { size: 32, weight: 700, max: 250 })
      text(`${b.wickets}/${b.runs} (${formatOvers(b.balls, s.setup.rules.ballsPerOver)})`, W - 90, y + 180 + i * 50, { size: 32, align: 'right', color: '#f5c542', weight: 700 })
    })
    y += 220 + n * 50
  }
  const star = matchLines(s).find((l) => l.potm)
  if (star) {
    text('PLAYER OF THE MATCH', W / 2, y + 60, { size: 40, align: 'center', color: '#b9ae93', ...title })
    text(name(star.id).toUpperCase(), W / 2, y + 140, { size: 84, align: 'center', color: gold, max: W - 160, ...title })
  }
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not make the image'))), 'image/png'))
}

export async function shareScorecard(match: Match, s: MatchState, name: (id: string) => string) {
  try {
    const blob = await drawScorecard(match, s, name)
    const file = new File([blob], `choco-boyz-${new Date(match.createdAt).toISOString().slice(0, 10)}.png`, { type: 'image/png' })
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Choco Boyz Cricket' }); return } catch (e) { if ((e as Error).name === 'AbortError') return }
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
    toast('Scorecard image downloaded', 'good')
  } catch (e) {
    console.error(e)
    toast('Could not make the scorecard image', 'bad')
  }
}
