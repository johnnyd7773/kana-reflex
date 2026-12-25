import type { Microphone } from '../audio/microphone'
import type { Segment } from '../audio/segmenter'
import type { Kana } from '../kana'
import type { Scored } from './ctc'
import { judgeClip, type Verdict } from './judge'
import { PhonemeEngine } from './phoneme'

let engine: Promise<PhonemeEngine> | null = null

/** 整個 app 共用一個模型；失敗後可重試 */
export function loadEngine(onStatus: (s: string) => void): Promise<PhonemeEngine> {
  engine ??= (async () => {
    onStatus('載入模型…')
    const e = new PhonemeEngine()
    try {
      await e.load((v) => onStatus(v < 1 ? `下載模型 ${Math.round(v * 100)}%（只需一次）` : '準備模型…'))
      return e
    } catch (err) { e.dispose(); engine = null; throw err }
  })()
  return engine
}

/** 聽一次發音並判斷；中止時回傳 null */
export async function listenFor(
  target: Kana, mic: Microphone, phoneme: PhonemeEngine, signal: AbortSignal, onHeard?: () => void,
): Promise<{ seg: Segment; verdict: Verdict } | null> {
  type Early = { length: number; result: Promise<Scored[]> }
  let early: Early | null = null
  const seg = await mic.next(signal, (clip) => {
    const result = phoneme.recognize(clip)
    result.catch(() => {}) // 作廢的預判若失敗可忽略；採用時下方仍會收到錯誤
    early = { length: clip.length, result }
  })
  if (!seg) return null
  onHeard?.()
  // 音框只會增加，長度相同就代表預判後沒有再出聲，可直接採用
  const guess = early as Early | null
  const ranked = await (guess?.length === seg.clip.length ? guess.result : phoneme.recognize(seg.clip))
  return signal.aborted ? null : { seg, verdict: judgeClip(ranked, target, seg.clip) }
}
