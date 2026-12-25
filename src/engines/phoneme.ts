import type { Scored } from './ctc'

export class PhonemeEngine {
  threads = 0
  private worker = new Worker(new URL('./phoneme.worker.ts', import.meta.url), { type: 'module' })
  private pending = new Map<number, { resolve: (r: Scored[]) => void; reject: (e: Error) => void }>()
  private nextId = 1

  load(onProgress: (p: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      this.worker.onerror = (e) => reject(new Error(e.message || '模型載入失敗'))
      this.worker.onmessage = ({ data }) => {
        if (data.type === 'progress') onProgress(data.value)
        else if (data.type === 'ready') { this.threads = data.threads; resolve() }
        else if (data.type === 'result') { this.pending.get(data.id)?.resolve(data.ranked); this.pending.delete(data.id) }
        else if (data.id) { this.pending.get(data.id)?.reject(new Error(data.message)); this.pending.delete(data.id) }
        else reject(new Error(data.message))
      }
      this.worker.postMessage({ type: 'load' })
    })
  }

  dispose() { this.worker.terminate() }

  recognize(clip: Float32Array): Promise<Scored[]> {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.worker.postMessage({ type: 'infer', id, clip })
    })
  }
}
