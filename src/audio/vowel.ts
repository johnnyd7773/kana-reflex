import { SAMPLE_RATE } from './segmenter'

const N = 512, HOP = 160
const bins = (lo: number, hi: number) => {
  const out: number[] = []
  for (let k = 0; k <= N / 2; k++) { const hz = (k * SAMPLE_RATE) / N; if (hz >= lo && hz < hi) out.push(k) }
  return out
}
const LOW = bins(300, 700), HIGH = bins(1000, 1700)
const HANN = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)))

/** 母音明亮度（dB）：1000–1700 Hz 相對 300–700 Hz 的能量。a 偏高、o 很低 */
export function vowelBrightness(clip: Float32Array): number | null {
  const frames: { at: number; power: number }[] = []
  for (let at = 0; at < clip.length - N; at += HOP) {
    let power = 0
    for (let i = 0; i < N; i++) power += clip[at + i] ** 2
    frames.push({ at, power })
  }
  const max = Math.max(0, ...frames.map((f) => f.power))
  if (max === 0) return null
  const energy = (at: number, ks: number[]) => ks.reduce((sum, k) => {
    let re = 0, im = 0
    for (let i = 0; i < N; i++) {
      const x = clip[at + i] * HANN[i], w = (2 * Math.PI * k * i) / N
      re += x * Math.cos(w); im -= x * Math.sin(w)
    }
    return sum + re * re + im * im
  }, 0)
  let low = 1e-12, high = 1e-12
  // 只看夠大聲的音框，也就是母音部分
  for (const f of frames) if (f.power > 0.4 * max) { low += energy(f.at, LOW) / f.power; high += energy(f.at, HIGH) / f.power }
  return 10 * Math.log10(high / low)
}
