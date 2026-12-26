import { KANA, shuffle } from './kana'
import { masteryOf, weakest, type Level } from './mastery'
import { toKatakana, type Card, type CardResult, type Mode } from './practice'

export const ROUND = 46
const COPIES: Record<Level, number> = { weak: 3, learning: 2, new: 1, mastered: 1 }
const REVIEW = 8 // 每輪至少留這麼多張給已熟練的字，避免忘記
const FRESH = 12 // 弱項很多時，每輪仍至少介紹這麼多個沒練過的字
const GAP = 3    // 同一個字盡量至少隔幾張

export function cardsOf(mode: Mode): Card[] {
  const hira = KANA.map((kana) => ({ kana, face: kana.kana }))
  const kata = KANA.map((kana) => ({ kana, face: toKatakana(kana.kana) }))
  return mode === 'hiragana' ? hira : mode === 'katakana' ? kata : [...hira, ...kata]
}

/** 一輪練習：弱項最多出現 3 次，熟練的字讓出位置但仍會抽查 */
export function buildDeck(mode: Mode, log: CardResult[]): Card[] {
  const cards = shuffle(cardsOf(mode))
  const levels = masteryOf(cards.map((c) => c.face), log)
  const at = (l: Level) => cards.filter((c) => levels.get(c.face)!.level === l)
  const known = at('mastered')
  const review = known.slice(0, REVIEW)
  const fresh = at('new')
  // 每張先排第 1 次，再排第 2、3 次；弱項優先
  const wanted = [...fresh.slice(0, FRESH), ...at('weak'), ...at('learning'), ...fresh.slice(FRESH)]
  for (let n = 1; n < 3; n++)
    for (const l of ['weak', 'learning'] as const) if (COPIES[l] > n) wanted.push(...at(l))
  const deck = [...wanted.slice(0, ROUND - review.length), ...review]
  deck.push(...known.slice(REVIEW, REVIEW + ROUND - deck.length))
  return spread(deck)
}

/** 最弱的 10 個字各練 2 次 */
export function buildWeakDeck(mode: Mode, log: CardResult[]): Card[] {
  const cards = cardsOf(mode)
  const faces = new Set(weakest(masteryOf(cards.map((c) => c.face), log).values()).map((m) => m.face))
  const weak = cards.filter((c) => faces.has(c.face))
  return spread([...weak, ...weak])
}

/** 隨機排列，並盡量避免同一個字太靠近 */
export function spread(deck: Card[]): Card[] {
  const left = shuffle(deck)
  const out: Card[] = []
  while (left.length) {
    const count = new Map<string, number>()
    for (const c of left) count.set(c.face, (count.get(c.face) ?? 0) + 1)
    const max = Math.max(...count.values())
    let pick = -1
    for (let gap = GAP; gap >= 0 && pick < 0; gap--) {
      const near = new Set(gap ? out.slice(-gap).map((c) => c.face) : [])
      const ok = (c: Card) => !near.has(c.face)
      // 剩餘次數太多時先消化，免得最後擠在一起
      if (max > 1 && left.length <= max * (GAP + 1)) pick = left.findIndex((c) => ok(c) && count.get(c.face) === max)
      if (pick < 0) pick = left.findIndex(ok)
    }
    out.push(...left.splice(pick, 1))
  }
  return out
}
