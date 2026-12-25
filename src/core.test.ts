import { expect, test } from 'vitest'
import { KANA, sameSound } from './kana'
import { judge, TOLERANCE } from './engines/judge'
import { vowelBrightness } from './audio/vowel'
import { buildDeck, summarizeRound, toKatakana, type CardResult } from './practice'
import { ctcLogProb, rank, VOCAB, REPEAT } from './engines/ctc'
import { matches } from './engines/webSpeech'
import { Segmenter } from './audio/segmenter'
import { summarize, type Trial } from './stats'

const k = (c: string) => KANA.find((x) => x.kana === c)!

test('46 個清音，音素都在模型詞彙表內', () => {
  expect(KANA).toHaveLength(46)
  for (const x of KANA) for (const p of x.phones) expect(VOCAB[p], x.kana).toBeGreaterThan(0)
  expect(sameSound(k('お'), k('を'))).toBe(true)
  expect(sameSound(k('お'), k('あ'))).toBe(false)
})

test('CTC 機率與窮舉所有路徑一致', () => {
  const p = [[.5, .3, .2], [.1, .6, .3], [.4, .4, .2], [.3, .2, .5]]
  const prob = Float64Array.from(p.flat())
  for (const seq of [[1], [1, 2], [1, 1], [2, 1]]) {
    let total = 0
    for (let n = 0; n < 81; n++) {
      const path = [0, 1, 2, 3].map((t) => Math.floor(n / 3 ** t) % 3)
      const out = path.filter((s, t) => s !== 0 && s !== path[t - 1])
      if (out.join() === seq.join()) total += path.reduce((a, s, t) => a * p[t][s], 1)
    }
    expect(Math.exp(ctcLogProb(prob, 4, 3, seq))).toBeCloseTo(total, 5)
  }
})

test('rank 選出 logits 中的假名', () => {
  const path = Array.from({ length: REPEAT }, () => [0, VOCAB.k, VOCAB.k, 0, VOCAB.i, 0]).flat()
  const logits = new Float32Array(path.length * 47)
  path.forEach((s, t) => { logits[t * 47 + s] = 10 })
  expect(rank(logits, path.length, 47)[0].phones).toBe('k i')
})

test('內建辨識結果比對', () => {
  for (const s of ['き', 'キ', '木', 'ki', 'きー', 'きき。']) expect(matches(s, k('き')), s).toBe(true)
  for (const s of ['し', '木曜', '', 'ち']) expect(matches(s, k('き')), s).toBe(false)
  expect(matches('お', k('を'))).toBe(true)
  expect(matches('ん', k('ん'))).toBe(true)
})

test('判定容許些微差距，但不放過明顯錯誤', () => {
  const ranked = (gap: number) => [{ phones: 'n e', score: -5 }, { phones: 'r e', score: -5 - gap }]
  expect(judge(ranked(TOLERANCE), k('れ')).accepted).toBe(true)
  expect(judge(ranked(TOLERANCE + 1), k('れ')).accepted).toBe(false)
  expect(judge(ranked(3), k('ね'))).toEqual({ accepted: true, margin: 0, heard: 'ne' })
})

test('母音音色排除 a／o 混淆', () => {
  const ranked = [{ phones: 'a', score: -1 }, { phones: 'o', score: -17 }]
  expect(judge(ranked, k('お'), -28).accepted).toBe(true)
  expect(judge(ranked, k('あ'), -28).accepted).toBe(false)
  expect(judge(ranked, k('お'), 3).accepted).toBe(false)
  expect(judge(ranked, k('あ'), 3).accepted).toBe(true)
  expect(judge([{ phones: 'w a', score: -1 }], k('わ'), -30).accepted).toBe(true)
  const tone = (lo: number, hi: number) => Float32Array.from({ length: 6400 }, (_, i) =>
    lo * Math.sin(2 * Math.PI * 500 * i / 16000) + hi * Math.sin(2 * Math.PI * 1300 * i / 16000))
  expect(vowelBrightness(tone(.1, .01))).toBeCloseTo(-20, 0)
  expect(vowelBrightness(tone(.05, .1))).toBeCloseTo(6, 0)
  expect(vowelBrightness(new Float32Array(6400))).toBeNull()
})

test('三種模式的牌組', () => {
  const kata = /^[ァ-ヶ]$/
  for (const mode of ['hiragana', 'katakana', 'mixed'] as const) {
    const deck = buildDeck(mode)
    expect(new Set(deck.map((c) => c.kana.kana)).size).toBe(46)
    expect(deck.filter((c) => kata.test(c.face))).toHaveLength({ hiragana: 0, katakana: 46, mixed: 23 }[mode])
  }
  expect(toKatakana('をんふ')).toBe('ヲンフ')
})

test('練習結果：誤判不算錯，跳過要加強', () => {
  const r = (outcome: CardResult['outcome'], misses: number, reactionMs: number | null): CardResult => ({ face: 'あ', kana: 'あ', outcome, misses, reactionMs, at: 0 })
  const s = summarizeRound([r('passed', 0, 500), r('passed', 2, 3000), r('override', 1, 700), r('skipped', 0, null)])
  expect(s).toMatchObject({ total: 4, firstTry: 2, medianMs: 700 })
  expect(s.missed).toHaveLength(2)
})

test('預判的錄音與最終相同；中途又出聲則以新的為準', () => {
  const run = (levels: [number, number][]) => {
    const s = new Segmenter(); const early: Float32Array[] = []; let final; let t = 0
    for (const [level, n] of levels) for (let i = 0; i < n; i++) final = s.push(new Float32Array(320).fill(level), (t += 20), (c) => early.push(c)) ?? final
    return { early, final: final! }
  }
  const once = run([[.001, 50], [.1, 15], [.001, 30]])
  expect(once.early).toHaveLength(1)
  expect(once.early[0]).toEqual(once.final.clip)
  const resumed = run([[.001, 50], [.1, 10], [.001, 7], [.1, 10], [.001, 30]])
  expect(resumed.early).toHaveLength(2)
  expect(resumed.early[0].length).toBeLessThan(resumed.final.clip.length)
  expect(resumed.early[1]).toEqual(resumed.final.clip)
})

function feed(levels: [number, number][]) {
  const s = new Segmenter(); const out = []; let t = 0
  for (const [level, n] of levels) for (let i = 0; i < n; i++) {
    const seg = s.push(new Float32Array(320).fill(level), (t += 20))
    if (seg) out.push(seg)
  }
  return out
}

test('切出一次發音，忽略短促雜音', () => {
  const [seg, ...rest] = feed([[.001, 50], [.1, 15], [.001, 30]])
  expect(rest).toHaveLength(0)
  expect(seg.endMs - seg.startMs).toBe(300)
  expect(seg.clip.length).toBeGreaterThanOrEqual(15 * 320)
  expect(feed([[.001, 50], [.1, 2], [.001, 30]])).toHaveLength(0)
  expect(feed([[.001, 50]])).toHaveLength(0)
})

test('成績統計', () => {
  const t = (task: 'correct' | 'wrong', accepted: boolean, latencyMs: number): Trial =>
    ({ engine: 'phoneme', task, accepted, latencyMs, target: 'か', spoken: 'か', heard: '', margin: 0, at: 0 })
  const s = summarize([t('correct', true, 100), t('correct', false, 300), t('wrong', false, 200)], 'phoneme')
  expect(s).toMatchObject({ acceptRate: .5, rejectRate: 1, medianMs: 200, missed: ['か'] })
  expect(summarize([], 'phoneme').acceptRate).toBeNull()
})
