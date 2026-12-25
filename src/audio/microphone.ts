import { SAMPLE_RATE, Segmenter, type Segment } from './segmenter'

export class Microphone {
  private seg = new Segmenter()
  private waiting: ((s: Segment | null) => void) | null = null
  private onEarly?: (clip: Segment['clip']) => void
  private constructor(private ctx: AudioContext, private stream: MediaStream) {}

  static async open(): Promise<Microphone> {
    const stream = await navigator.mediaDevices.getUserMedia({
      // 降噪可能吃掉短促的子音，所以關閉
      audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    })
    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
    const mic = new Microphone(ctx, stream)
    try {
      await ctx.audioWorklet.addModule(`${import.meta.env.BASE_URL}capture-worklet.js`)
      const node = new AudioWorkletNode(ctx, 'capture')
      node.port.onmessage = ({ data }) => {
        if (!mic.waiting) return
        const s = mic.seg.push(data, performance.now(), mic.onEarly)
        if (s) mic.finish(s)
      }
      ctx.createMediaStreamSource(stream).connect(node)
      await ctx.resume()
      return mic
    } catch (e) { mic.close(); throw e }
  }

  /** 等待下一次發音；中止時回傳 null */
  next(signal: AbortSignal, onEarly?: (clip: Segment['clip']) => void): Promise<Segment | null> {
    if (signal.aborted) return Promise.resolve(null)
    this.seg.reset()
    this.onEarly = onEarly
    return new Promise((resolve) => {
      const abort = () => this.finish(null)
      signal.addEventListener('abort', abort, { once: true })
      this.waiting = (s) => { signal.removeEventListener('abort', abort); resolve(s) }
    })
  }

  private finish(s: Segment | null) { const w = this.waiting; this.waiting = null; w?.(s) }

  /** 播放提示音，並等到餘音結束 */
  async tone(kind: 'right' | 'wrong'): Promise<void> {
    if (this.ctx.state === 'closed') return
    const notes = kind === 'right' ? [[880, 0], [1320, 0.07]] : [[220, 0], [175, 0.12]]
    const length = kind === 'right' ? 0.09 : 0.14
    for (const [hz, at] of notes) {
      const t = this.ctx.currentTime + at
      const osc = new OscillatorNode(this.ctx, { frequency: hz, type: kind === 'right' ? 'sine' : 'triangle' })
      const gain = new GainNode(this.ctx, { gain: 0 })
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.25, t + 0.01)
      gain.gain.linearRampToValueAtTime(0, t + length)
      osc.connect(gain).connect(this.ctx.destination)
      osc.start(t)
      osc.stop(t + length)
    }
    // 手機喇叭有輸出延遲，多等一點避免提示音被麥克風收進去
    await new Promise((r) => setTimeout(r, (kind === 'right' ? 170 : 270) + 150))
  }

  close() { this.finish(null); this.stream.getTracks().forEach((t) => t.stop()); void this.ctx.close() }
}
