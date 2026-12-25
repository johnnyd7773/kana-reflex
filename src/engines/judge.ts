import type { Kana } from '../kana'
import { vowelBrightness } from '../audio/vowel'
import type { Scored } from './ctc'

/**
 * 目標音與最高分的差距在此範圍內就算念對，以 46 段真人錄音校準。
 * 再放寬會開始放過「る→ろ」「ち→き」這類易混淆的錯誤。
 */
export const TOLERANCE = 9

// 模型常把單念的 o 聽成 a。真人與合成語音中，a 都高於 -6 dB，o 都低於 -2 dB
const NOT_A_BELOW = -12
const NOT_O_ABOVE = 0

export function excludeVowel(ranked: Scored[], brightness: number | null): Scored[] {
  if (brightness === null) return ranked
  return ranked.filter(({ phones }) => {
    // わ 的開頭接近 u，明亮度本來就可能很低
    if (brightness < NOT_A_BELOW) return !phones.endsWith('a') || phones === 'w a'
    if (brightness > NOT_O_ABOVE) return !phones.endsWith('o')
    return true
  })
}

export interface Verdict { accepted: boolean; margin: number | null; heard: string }

export function judge(ranked: Scored[], target: Kana, brightness: number | null = null): Verdict {
  const left = excludeVowel(ranked, brightness)
  const mine = left.find((r) => r.phones === target.phones.join(' '))
  const margin = mine ? mine.score - left[0].score : null
  return { accepted: margin !== null && margin >= -TOLERANCE, margin, heard: left[0].phones.replace(' ', '') }
}

export const judgeClip = (ranked: Scored[], target: Kana, clip: Float32Array) => judge(ranked, target, vowelBrightness(clip))
