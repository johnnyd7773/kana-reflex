import { strToU8, zipSync } from 'fflate'
import { encodeWav } from './audio/wav'
import { run } from './db'
import { judgeVoice, trainVoice, type VoiceModel } from './engines/voice'
import { KANA, type Kana } from './kana'

export const ROUNDS = 3
export const TOTAL = ROUNDS * KANA.length

/** 聲音校正的一段錄音，只存在這個瀏覽器 */
export interface VoiceClip { key: string; round: number; kana: string; at: number; wav: Uint8Array<ArrayBuffer>; x: Float32Array<ArrayBuffer> }

const ENABLED = 'voice-enabled'
const byKana = new Map(KANA.map((k) => [k.kana, k]))
let cached: Promise<VoiceModel | null> | null = null

export const isVoiceEnabled = () => localStorage.getItem(ENABLED) !== 'no'
export function setVoiceEnabled(on: boolean) { localStorage.setItem(ENABLED, on ? 'yes' : 'no') }

export const loadVoiceClips = () => run('voice', 'readonly', (s) => s.getAll() as IDBRequest<VoiceClip[]>)
export const countVoiceClips = () => run('voice', 'readonly', (s) => s.count())

export async function saveVoiceClip(round: number, kana: Kana, samples: Float32Array, x: Float32Array<ArrayBuffer>) {
  const clip: VoiceClip = { key: `${round}-${kana.kana}`, round, kana: kana.kana, at: Date.now(), wav: encodeWav(samples), x }
  await run('voice', 'readwrite', (s) => s.put(clip))
  cached = null
}

export async function deleteVoiceClip(key: string) { await run('voice', 'readwrite', (s) => s.delete(key)); cached = null }
export async function deleteVoice() { await run('voice', 'readwrite', (s) => s.clear()); cached = null }

const train = (clips: VoiceClip[]) => trainVoice(clips.map((c) => ({ phones: byKana.get(c.kana)!.phones.join(' '), x: c.x })))

/** 校正完成時回傳專屬分類器，否則為 null */
export function loadVoiceModel(): Promise<VoiceModel | null> {
  cached ??= loadVoiceClips().then((clips) => (clips.length >= TOTAL ? train(clips) : null))
    .catch(() => { cached = null; return null })
  return cached
}
export const activeVoiceModel = async () => (isVoiceEnabled() ? loadVoiceModel() : null)

export interface VoiceCheck { accepted: number; total: number; unstable: { kana: string; heard: string[] }[] }

/** 輪流用兩輪訓練、考第三輪，找出各輪念法不一致的字 */
export function checkVoice(clips: VoiceClip[]): VoiceCheck {
  const wrong = new Map<string, string[]>()
  let accepted = 0
  for (const round of new Set(clips.map((c) => c.round))) {
    const model = train(clips.filter((c) => c.round !== round))
    for (const c of clips.filter((c) => c.round === round)) {
      const v = judgeVoice(model, byKana.get(c.kana)!, c.x)
      if (v.accepted) accepted++
      else wrong.set(c.kana, [...(wrong.get(c.kana) ?? []), v.heard])
    }
  }
  return { accepted, total: clips.length, unstable: [...wrong].map(([kana, heard]) => ({ kana, heard })) }
}

export function zipVoice(clips: VoiceClip[]): Uint8Array<ArrayBuffer> {
  const files: Record<string, Uint8Array> = {}
  const list = clips.map(({ round, kana, at, wav }) => {
    const file = `${round}_${byKana.get(kana)!.romaji}_${at}.wav`
    files[file] = wav
    return { file, round, kana, at }
  })
  files['voice.json'] = strToU8(JSON.stringify({ app: 'kana-reflex', version: 1, userAgent: navigator.userAgent, clips: list }, null, 1))
  return zipSync(files, { level: 1 }) as Uint8Array<ArrayBuffer>
}
