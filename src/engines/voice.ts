import type { Kana } from '../kana'
import type { Verdict } from './judge'

/** 用使用者自己的錄音訓練的分類器（ridge regression） */
export interface VoiceModel { classes: string[]; mean: Float64Array; scale: Float64Array; weights: Float64Array[] }
export interface VoiceSample { phones: string; x: Float32Array }

const LAMBDA = 0.1
/** 與最高分差距在此範圍內就算對。以 183 段錄音跨輪驗證：接受 96.7%，誤放 0.21% */
export const VOICE_TOLERANCE = 0.1

export function trainVoice(samples: VoiceSample[]): VoiceModel {
  const n = samples.length, D = samples[0].x.length
  const classes = [...new Set(samples.map((s) => s.phones))].sort()
  const mean = new Float64Array(D), scale = new Float64Array(D)
  for (const { x } of samples) for (let d = 0; d < D; d++) mean[d] += x[d] / n
  for (const { x } of samples) for (let d = 0; d < D; d++) scale[d] += (x[d] - mean[d]) ** 2 / n
  for (let d = 0; d < D; d++) scale[d] = 1 / (Math.sqrt(scale[d]) + 1e-3)
  const Z = samples.map(({ x }) => Float64Array.from(x, (v, d) => (v - mean[d]) * scale[d]))

  // 特徵數遠多於錄音數，用對偶形式只需解 n×n
  const G = Z.map((a, i) => Float64Array.from(Z, (b, j) => {
    if (j > i) return 0
    let s = 0
    for (let d = 0; d < D; d++) s += a[d] * b[d]
    return s / D + (i === j ? LAMBDA : 0)
  }))
  // Cholesky：G = L Lᵀ
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = G[i][j]
    for (let k = 0; k < j; k++) s -= G[i][k] * G[j][k]
    G[i][j] = i === j ? Math.sqrt(s) : s / G[j][j]
  }
  const weights = classes.map((c) => {
    const a = Float64Array.from(samples, (s) => (s.phones === c ? 1 : 0) - 1 / classes.length)
    for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) a[i] -= G[i][k] * a[k]; a[i] /= G[i][i] }
    for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) a[i] -= G[k][i] * a[k]; a[i] /= G[i][i] }
    const w = new Float64Array(D)
    for (let i = 0; i < n; i++) for (let d = 0; d < D; d++) w[d] += (a[i] * Z[i][d]) / D
    return w
  })
  return { classes, mean, scale, weights }
}

export function voiceScores(m: VoiceModel, x: Float32Array): number[] {
  const z = Float64Array.from(x, (v, d) => (v - m.mean[d]) * m.scale[d])
  return m.weights.map((w) => { let s = 0; for (let d = 0; d < z.length; d++) s += w[d] * z[d]; return s })
}

/** 這個音是否錄過校正；沒錄過就要改用通用辨識 */
export const knows = (m: VoiceModel, k: Kana) => m.classes.includes(k.phones.join(' '))

export function judgeVoice(m: VoiceModel, target: Kana, x: Float32Array): Verdict {
  const s = voiceScores(m, x)
  const best = s.indexOf(Math.max(...s))
  const mine = m.classes.indexOf(target.phones.join(' '))
  const margin = mine < 0 ? null : s[mine] - s[best]
  return { accepted: margin !== null && margin >= -VOICE_TOLERANCE, margin, heard: m.classes[best].replace(' ', '') }
}
