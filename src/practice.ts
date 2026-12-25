import type { Kana } from './kana'

export type Mode = 'hiragana' | 'katakana' | 'mixed'
export const MODES: { id: Mode; name: string; sample: string }[] = [
  { id: 'hiragana', name: '平假名', sample: 'あ' },
  { id: 'katakana', name: '片假名', sample: 'ア' },
  { id: 'mixed', name: '混合', sample: 'あア' },
]
export const REVEAL_AFTER = 3

export interface Card { kana: Kana; face: string }
/** passed：念對；override：使用者按「我念對了」；skipped：跳過 */
export type Outcome = 'passed' | 'override' | 'skipped'
export interface CardResult { face: string; kana: string; misses: number; outcome: Outcome; reactionMs: number | null; at: number; heard?: string[] /* 每次判錯時聽成什麼 */; voice?: boolean /* 使用聲音校正 */ }

export const toKatakana = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))

/** 一次就念對；「我念對了」代表 app 誤判，前面的錯誤不算 */
export const firstTry = (r: CardResult) => r.outcome === 'override' || (r.outcome === 'passed' && r.misses === 0)

export function summarizeRound(results: CardResult[]) {
  const times = results.filter(firstTry).flatMap((r) => r.reactionMs ?? []).sort((a, b) => a - b)
  return {
    total: results.length,
    firstTry: results.filter(firstTry).length,
    medianMs: times.length ? times[Math.floor(times.length / 2)] : null,
    missed: results.filter((r) => !firstTry(r)),
  }
}
