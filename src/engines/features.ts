import { SAMPLE_RATE } from '../audio/segmenter'

export const PAD = 4800
export const SEGMENTS = 6
const STEP = SAMPLE_RATE / 50 // 模型每 20ms 一個音框

/** 有聲音的範圍（取樣點），前後略留空間以保留子音 */
export function voicedSpan(clip: Float32Array): [number, number] {
  const e: number[] = []
  for (let i = 0; i < clip.length - 320; i += 160) {
    let sum = 0
    for (let j = 0; j < 320; j++) sum += clip[i + j] ** 2
    e.push(sum)
  }
  const floor = 0.03 * Math.max(0, ...e)
  const first = e.findIndex((x) => x > floor), last = e.findLastIndex((x) => x > floor)
  return first < 0 ? [0, clip.length] : [Math.max(0, first - 3) * 160, (last + 2) * 160]
}

/** 把發音切成 6 段，各取模型中間層的平均，得到固定長度的特徵 */
export function pool(hidden: Float32Array, T: number, D: number, [from, to]: [number, number]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(SEGMENTS * D)
  const a = (PAD + from) / STEP, b = (PAD + to) / STEP
  for (let s = 0; s < SEGMENTS; s++) {
    const t0 = Math.min(T - 1, Math.floor(a + ((b - a) * s) / SEGMENTS))
    const t1 = Math.min(T, Math.max(t0 + 1, Math.ceil(a + ((b - a) * (s + 1)) / SEGMENTS)))
    for (let t = t0; t < t1; t++) for (let d = 0; d < D; d++) out[s * D + d] += hidden[t * D + d] / (t1 - t0)
  }
  return out
}

/** 在 ONNX 檔尾附加一個輸出。protobuf 串接等於合併，因此不必改動或重新下載模型 */
export function extraOutput(name: string): Uint8Array<ArrayBuffer> {
  const field = (no: number, body: number[]) => {
    const size: number[] = []
    for (let n = body.length; ; n >>= 7) { size.push((n & 127) | (n > 127 ? 128 : 0)); if (n <= 127) break }
    return [(no << 3) | 2, ...size, ...body]
  }
  // ModelProto.graph(7) → GraphProto.output(12) → ValueInfoProto.name(1)
  return Uint8Array.from(field(7, field(12, field(1, [...new TextEncoder().encode(name)]))))
}
