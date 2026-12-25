import { strToU8, zipSync } from 'fflate'
import { encodeWav } from './audio/wav'
import { KANA } from './kana'

/** 使用者按「我念對了」時保留的錄音，只存在這個瀏覽器的 IndexedDB */
export interface Clip { face: string; kana: string; heard: string; margin: number | null; at: number; wav: Uint8Array<ArrayBuffer> }

const DB = 'kana-reflex', STORE = 'misjudged'
const KEEP = 500 // 約 10 MB

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = work(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

export const countClips = () => run('readonly', (s) => s.count())
export const loadClips = () => run('readonly', (s) => s.getAll() as IDBRequest<Clip[]>)
export const deleteClips = () => run('readwrite', (s) => s.clear())

export async function saveClip(clip: Omit<Clip, 'wav'>, samples: Float32Array): Promise<void> {
  await run('readwrite', (s) => s.add({ ...clip, wav: encodeWav(samples) }))
  const keys = await run('readonly', (s) => s.getAllKeys())
  const extra = keys.length - KEEP
  if (extra > 0) await run('readwrite', (s) => s.delete(IDBKeyRange.upperBound(keys[extra - 1])))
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
