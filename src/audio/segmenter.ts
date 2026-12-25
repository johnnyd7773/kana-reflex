export const SAMPLE_RATE = 16000
const FRAME_MS = 20
const PRE = 8        // 往前保留 160ms，避免切掉子音
const START = 2      // 連續 40ms 超過門檻才算開口
const TAIL = 5       // 結尾保留 100ms；安靜到這裡就先送出預判
const END = 12       // 安靜 240ms 視為念完
const MAX = 100      // 單次最長 2 秒
const MIN_VOICED = 4 // 少於 80ms 視為雜音

export interface Segment { clip: Float32Array<ArrayBuffer>; startMs: number; endMs: number }

/** 以音量切出一次發音。輸入固定為 20ms 音框 */
export class Segmenter {
  private frames: Float32Array[] = []
  private noise = 0.003
  private loud = 0
  private quiet = 0
  private voiced = 0
  private speaking = false
  private startMs = 0

  reset() { this.frames = []; this.loud = this.quiet = this.voiced = 0; this.speaking = false }

  /** onEarly：可能已念完時先給出錄音。若之後沒再出聲，最終的 clip 會與它完全相同 */
  push(frame: Float32Array, nowMs: number, onEarly?: (clip: Segment['clip']) => void): Segment | null {
    let sum = 0
    for (const s of frame) sum += s * s
    const rms = Math.sqrt(sum / frame.length)
    const isLoud = rms > Math.max(0.006, this.noise * (this.speaking ? 2 : 3))
    this.frames.push(frame)

    if (!this.speaking) {
      if (isLoud) this.loud++
      else { this.loud = 0; this.noise = this.noise * 0.95 + rms * 0.05 }
      if (this.loud >= START) {
        this.speaking = true
        this.voiced = this.loud
        this.quiet = 0
        this.startMs = nowMs - START * FRAME_MS
      } else if (this.frames.length > PRE + START) this.frames.shift()
      return null
    }

    if (isLoud) { this.voiced++; this.quiet = 0 } else this.quiet++
    if (this.quiet === TAIL && this.voiced >= MIN_VOICED && this.frames.length < MAX) onEarly?.(concat(this.frames))
    if (this.quiet < END && this.frames.length < MAX) return null

    const kept = this.frames.slice(0, this.frames.length - Math.max(0, this.quiet - TAIL))
    const segment = { clip: concat(kept), startMs: this.startMs, endMs: nowMs - this.quiet * FRAME_MS }
    const enough = this.voiced >= MIN_VOICED
    // 持續噪音會一路錄到上限；提高底噪估計，避免不斷誤觸
    if (this.quiet < END) this.noise = Math.max(this.noise, rms / 2)
    this.reset()
    return enough ? segment : null
  }
}

function concat(frames: Float32Array[]) {
  const out = new Float32Array(frames.reduce((n, f) => n + f.length, 0))
  let at = 0
  for (const f of frames) { out.set(f, at); at += f.length }
  return out
}
