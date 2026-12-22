import type { Highlight } from '../engine'
import { usePrefs } from './session'

let ctx: AudioContext | null = null
function tone(freq: number, at: number, length: number, type: OscillatorType = 'triangle', gain = 0.16) {
  ctx ??= new AudioContext()
  void ctx.resume()
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  const t = ctx.currentTime + at
  osc.type = type
  osc.frequency.value = freq
  g.gain.setValueAtTime(gain, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(g).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + length)
}
const TUNES: Record<Highlight | 'win', number[]> = {
  four: [523, 659, 784], six: [523, 659, 784, 1047], wicket: [330, 247, 165], fifty: [659, 784, 988, 1319],
  hat_trick: [392, 523, 659, 784, 1047], win: [523, 523, 659, 784, 659, 784, 1047],
}
export function celebrate(kind: Highlight | 'win') {
  const p = usePrefs.getState()
  if (p.sound) TUNES[kind].forEach((f, i) => tone(f, i * 0.1, 0.24, kind === 'wicket' ? 'sawtooth' : 'triangle'))
  if (p.vibrate) navigator.vibrate?.(kind === 'wicket' ? [120, 60, 120] : [50, 40, 50, 40, 90])
}
export function tap() {
  const p = usePrefs.getState()
  if (p.sound) tone(880, 0, 0.05, 'square', 0.05)
  if (p.vibrate) navigator.vibrate?.(12)
}
