import { KANA, shuffle, type Kana } from './kana'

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
export interface CardResult { face: string; kana: string; misses: number; outcome: Outcome; reactionMs: number | null; at: number }

export const toKatakana = (s: string) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))

export function buildDeck(mode: Mode): Card[] {
  return shuffle(KANA).map((kana, i) => {
    // 混合模式各半；牌已洗過，所以用順序決定即可
    const kata = mode === 'katakana' || (mode === 'mixed' && i % 2 === 1)
    return { kana, face: kata ? toKatakana(kana.kana) : kana.kana }
  })
    .map((c) => ({ c, r: Math.random() })).sort((a, b) => a.r - b.r).map(({ c }) => c)
}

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

const STORE = 'practice-log'
const KEEP = 5000

/** 保留紀錄供之後的弱項加強使用 */
export function saveResult(r: CardResult) {
  try {
    const log = JSON.parse(localStorage.getItem(STORE) ?? '[]') as CardResult[]
    localStorage.setItem(STORE, JSON.stringify([...log, r].slice(-KEEP)))
  } catch { /* 無痕模式或空間不足時仍可練習 */ }
}
