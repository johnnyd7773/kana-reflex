import { KANA } from '../kana'

export const VOCAB: Record<string, number> = {
  PAD: 0, a: 4, i: 5, u: 6, e: 7, o: 8, I: 9, U: 10, k: 11, g: 12, s: 13, z: 14, t: 15, d: 16, n: 17, h: 18,
  b: 19, p: 20, m: 21, y: 22, r: 23, w: 24, f: 25, j: 26, v: 27, N: 28, cl: 29, sh: 30, ch: 31, ts: 32, ky: 33,
  gy: 34, hy: 35, by: 36, py: 37, my: 38, ny: 39, ry: 40, fy: 41, dy: 42, kw: 43, gw: 44, pau: 45, sil: 46,
}

/** 模型是以句子訓練的，單音太短；重複數次給它上下文，初步測試準確率較高 */
export const REPEAT = 3
const PAD = 4800, GAP = 1600

export function buildInput(clip: Float32Array): Float32Array {
  const out = new Float32Array(PAD * 2 + clip.length * REPEAT + GAP * (REPEAT - 1))
  for (let r = 0; r < REPEAT; r++) out.set(clip, PAD + r * (clip.length + GAP))
  return out
}

/** 每個音框做 softmax，回傳 T×V 的機率 */
export function softmax(logits: Float32Array, T: number, V: number): Float64Array {
  const out = new Float64Array(T * V)
  for (let at = 0; at < T * V; at += V) {
    let max = -Infinity, sum = 0
    for (let v = 0; v < V; v++) max = Math.max(max, logits[at + v])
    for (let v = 0; v < V; v++) sum += out[at + v] = Math.exp(logits[at + v] - max)
    for (let v = 0; v < V; v++) out[at + v] /= sum
  }
  return out
}

/**
 * CTC forward：序列 seq 在 prob（T×V）下的對數機率，0 為 blank。
 * 直接用機率計算並逐框正規化，避免大量 log/exp，手機上才夠快。
 */
export function ctcLogProb(prob: Float64Array, T: number, V: number, seq: number[]): number {
  const L = [0, ...seq.flatMap((s) => [s, 0])]
  const n = L.length
  const a = new Float64Array(n)
  a[0] = prob[0]
  a[1] = prob[L[1]]
  let log = 0
  for (let t = 1; t < T; t++) {
    let sum = 0
    // 由後往前更新，a[j-1]、a[j-2] 仍是上一框的值
    for (let j = n - 1; j >= 0; j--) {
      let p = a[j]
      if (j > 0) p += a[j - 1]
      if (j > 1 && L[j] !== 0 && L[j] !== L[j - 2]) p += a[j - 2]
      sum += a[j] = p * prob[t * V + L[j]]
    }
    if (sum === 0) return -Infinity
    for (let j = 0; j < n; j++) a[j] /= sum
    log += Math.log(sum)
  }
  return log + Math.log(a[n - 1] + a[n - 2])
}

function sequences(phones: string[]): number[][] {
  const last = phones[phones.length - 1]
  const variants = [phones]
  if ('aiueo'.includes(last)) variants.push([...phones, last]) // 拉長音
  if ('iu'.includes(last) && phones.length > 1) variants.push([...phones.slice(0, -1), last.toUpperCase()]) // 母音無聲化
  return variants.flatMap((v) => [[], ['pau'], ['cl']].map((sep) =>
    Array.from({ length: REPEAT }, (_, r) => (r ? [...sep, ...v] : v)).flat().map((p) => VOCAB[p])))
}

const CANDIDATES = [...new Map(KANA.map((k) => [k.phones.join(' '), sequences(k.phones)]))]

export interface Scored { phones: string; score: number }

export function rank(logits: Float32Array, T: number, V: number): Scored[] {
  const prob = softmax(logits, T, V)
  return CANDIDATES
    .map(([phones, seqs]) => ({ phones, score: Math.max(...seqs.map((s) => ctcLogProb(prob, T, V, s))) }))
    .sort((a, b) => b.score - a.score)
}
