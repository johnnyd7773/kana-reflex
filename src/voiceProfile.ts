import { strToU8, zipSync } from 'fflate'
import { encodeWav } from './audio/wav'
import { run } from './db'
import { judgeVoice, trainVoice, type VoiceModel } from './engines/voice'
import { DAKUON, KANA, SEION, type Kana } from './kana'

export const ROUNDS = 3
/** 分兩組校正，先完成清音就能使用。ぢ、づ 與 じ、ず 同音，不必重複錄 */
export const SETS = { seion: SEION, dakuon: DAKUON.filter((k) => !'ぢづ'.includes(k.kana)) }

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

export const clipsOf = (set: Kana[], clips: VoiceClip[]) => clips.filter((c) => set.some((k) => k.kana === c.kana))
export const isComplete = (set: Kana[], clips: VoiceClip[]) => clipsOf(set, clips).length >= ROUNDS * set.length
/** 只用整組錄完的錄音；清音是基礎，沒錄完就還不能用 */
export const usableClips = (clips: VoiceClip[]) =>
  (isComplete(SETS.seion, clips) ? Object.values(SETS).filter((s) => isComplete(s, clips)).flatMap((s) => clipsOf(s, clips)) : [])

const train = (clips: VoiceClip[]) => trainVoice(clips.map((c) => ({ phones: byKana.get(c.kana)!.phones.join(' '), x: c.x })))

/** 至少完成清音時回傳專屬分類器，否則為 null */
export function loadVoiceModel(): Promise<VoiceModel | null> {
  cached ??= loadVoiceClips().then(usableClips).then((clips) => (clips.length ? train(clips) : null))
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
