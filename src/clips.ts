import { strToU8, zipSync } from 'fflate'
import { encodeWav } from './audio/wav'
import { run } from './db'
import { KANA } from './kana'

/** 使用者按「我念對了」時保留的錄音，只存在這個瀏覽器的 IndexedDB */
export interface Clip { face: string; kana: string; heard: string; margin: number | null; at: number; voice?: boolean; wav: Uint8Array<ArrayBuffer> }

const KEEP = 500 // 約 10 MB

export const countClips = () => run('misjudged', 'readonly', (s) => s.count())
export const loadClips = () => run('misjudged', 'readonly', (s) => s.getAll() as IDBRequest<Clip[]>)
export const deleteClips = () => run('misjudged', 'readwrite', (s) => s.clear())

export async function saveClip(clip: Omit<Clip, 'wav'>, samples: Float32Array): Promise<void> {
  await run('misjudged', 'readwrite', (s) => s.add({ ...clip, wav: encodeWav(samples) }))
  const keys = await run('misjudged', 'readonly', (s) => s.getAllKeys())
  const extra = keys.length - KEEP
  if (extra > 0) await run('misjudged', 'readwrite', (s) => s.delete(IDBKeyRange.upperBound(keys[extra - 1])))
}

export function zipClips(clips: Clip[]): Uint8Array<ArrayBuffer> {
  const files: Record<string, Uint8Array> = {}
  const list = clips.map(({ wav, ...info }, i) => {
    const romaji = KANA.find((k) => k.kana === info.kana)?.romaji ?? 'x'
    const file = `${String(i + 1).padStart(3, '0')}_${romaji}_${info.at}.wav`
    files[file] = wav
    return { file, ...info }
  })
  files['clips.json'] = strToU8(JSON.stringify({ app: 'kana-reflex', version: 1, userAgent: navigator.userAgent, clips: list }, null, 1))
  return zipSync(files, { level: 1 }) as Uint8Array<ArrayBuffer>
}
