import { strFromU8, unzipSync } from 'fflate'
import { expect, test } from 'vitest'
import { encodeWav } from './audio/wav'
import { zipClips } from './clips'
import { DAKUON, KANA, sameSound, SEION } from './kana'
import { extraOutput, pool, SEGMENTS, voicedSpan } from './engines/features'
import { judgeVoice, knows, trainVoice } from './engines/voice'
import { checkVoice, SETS, usableClips, type VoiceClip } from './voiceProfile'
import { judge, TOLERANCE } from './engines/judge'
import { vowelBrightness } from './audio/vowel'
import { buildDeck, buildWeakDeck } from './deck'
import { exportLog, mergeLog } from './log'
import { daily, mastery } from './mastery'
import { summarizeRound, toKatakana, type CardResult } from './practice'
import { ctcLogProb, rank, VOCAB, REPEAT } from './engines/ctc'
import { matches } from './engines/webSpeech'
import { Segmenter } from './audio/segmenter'
import { summarize, type Trial } from './stats'

const k = (c: string) => KANA.find((x) => x.kana === c)!

test('46 個清音與 25 個濁音、半濁音，音素都在模型詞彙表內', () => {
  expect(KANA).toHaveLength(71)
  expect(DAKUON.map((x) => x.kana).join('')).toBe('がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ')
  expect(DAKUON.map((x) => x.romaji).join(' ')).toBe('ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po')
  expect(sameSound(k('じ'), k('ぢ')) && sameSound(k('ず'), k('づ'))).toBe(true)
  expect(sameSound(k('か'), k('が'))).toBe(false)
  expect(SEION.map((x) => x.kana).join('')).toBe('あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん')
  expect(k('ゆ')).toEqual({ kana: 'ゆ', romaji: 'yu', phones: ['y', 'u'] })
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

const res = (face: string, reactionMs: number | null, misses = 0, outcome: CardResult['outcome'] = 'passed', at = 0): CardResult =>
  ({ face, kana: KANA.find((x) => x.kana === face || toKatakana(x.kana) === face)!.kana, misses, outcome, reactionMs, at })
const times = <T,>(n: number, x: T) => Array.from({ length: n }, () => x)

test('第一次練習：不重複出同一個字', () => {
  for (const mode of ['hiragana', 'katakana'] as const) {
    const deck = buildDeck(mode, [])
    expect(new Set(deck.map((c) => c.face)).size).toBe(46)
    expect(deck.every((c) => /[ァ-ヶ]/.test(c.face) === (mode === 'katakana'))).toBe(true)
  }
  expect(new Set(buildDeck('mixed', []).map((c) => c.face)).size).toBe(46)
  expect(toKatakana('をんふがぢぱ')).toBe('ヲンフガヂパ')
})

test('熟練度分級，且進步後會脫離弱項', () => {
  const lv = (rs: CardResult[]) => mastery('あ', rs).level
  const good = res('あ', 600), bad = res('あ', 600, 2), slow = res('あ', 4000), skip = res('あ', null, 0, 'skipped')
  expect(lv([])).toBe('new')
  expect(lv([bad])).toBe('weak')
  expect(lv([skip])).toBe('weak')
  expect(lv(times(5, slow))).toBe('weak')
  expect(lv([good])).toBe('learning')
  expect(lv(times(3, good))).toBe('mastered')
  expect(lv([bad, bad, good, good, good, good])).toBe('mastered')
  expect(lv([good, good, good, good, bad])).toBe('learning')
  expect(lv([good, good, good, bad, bad])).toBe('weak')
  expect(lv([res('あ', 600, 1, 'override')])).toBe('learning')
})

test('弱項更常出現，熟練的字仍會抽查，且不會連續重複', () => {
  const faces = KANA.map((x) => x.kana)
  const log = faces.flatMap((f, i) => (i < 6 ? [res(f, 600, 2)] : times(4, res(f, 600))))
  for (let n = 0; n < 50; n++) {
    const deck = buildDeck('hiragana', log)
    expect(deck).toHaveLength(46)
    const c = (f: string) => deck.filter((d) => d.face === f).length
    for (const f of faces.slice(0, 6)) expect(c(f)).toBe(3)
    for (const f of faces.slice(6)) expect(c(f)).toBeLessThanOrEqual(1)
    deck.forEach((d, i) => { if (i) expect(d.face).not.toBe(deck[i - 1].face) })
  }
  const allWeak = buildDeck('hiragana', faces.map((f) => res(f, 600, 2)))
  expect(new Set(allWeak.map((c) => c.face)).size).toBe(46)
  const mostlyWeak = buildDeck('mixed', [...faces.map((f) => res(f, 600, 2)), ...faces.flatMap((f) => times(3, res(toKatakana(f), 600)))])
  expect(mostlyWeak.filter((c) => /[ァ-ヶ]/.test(c.face))).toHaveLength(8)
  expect(buildDeck('hiragana', faces.flatMap((f) => times(3, res(f, 600))))).toHaveLength(46)
})

test('清音還沒熟練時，每輪仍會介紹濁音', () => {
  const log = SEION.map((x) => res(x.kana, 1500))
  const fresh = new Set(DAKUON.map((x) => x.kana))
  const deck = buildDeck('hiragana', log)
  expect(deck).toHaveLength(46)
  expect(deck.filter((c) => fresh.has(c.face))).toHaveLength(12)
  expect(buildDeck('katakana', [])).toHaveLength(46)
})

test('加強弱項：最弱 10 個字各兩次', () => {
  const faces = KANA.map((x) => x.kana)
  const log = faces.slice(0, 12).map((f, i) => res(f, i < 10 ? 600 : 1500, i < 10 ? 1 : 0))
  const deck = buildWeakDeck('hiragana', log)
  expect(deck).toHaveLength(20)
  expect(new Set(deck.map((c) => c.face))).toEqual(new Set(faces.slice(0, 10)))
  deck.forEach((d, i) => { if (i) expect(d.face).not.toBe(deck[i - 1].face) })
  expect(buildWeakDeck('hiragana', [])).toHaveLength(0)
  expect(buildWeakDeck('hiragana', [log[0]])).toHaveLength(2)
})

test('匯出誤判錄音：資訊與音檔對得上', () => {
  const wav = encodeWav(Float32Array.from([0, .5, -.5]))
  const files = unzipSync(zipClips([{ face: 'ロ', kana: 'ろ', heard: 'no', margin: -20, at: 123, wav }]))
  expect(Object.keys(files).sort()).toEqual(['001_ro_123.wav', 'clips.json'])
  expect(files['001_ro_123.wav']).toEqual(wav)
  expect(JSON.parse(strFromU8(files['clips.json'])).clips).toEqual([{ file: '001_ro_123.wav', face: 'ロ', kana: 'ろ', heard: 'no', margin: -20, at: 123 }])
})

test('特徵：找出有聲範圍並分段平均', () => {
  const clip = new Float32Array(9600)
  clip.fill(.1, 3200, 6400)
  const [a, b] = voicedSpan(clip)
  expect(a).toBeLessThan(3200); expect(a).toBeGreaterThan(2400)
  expect(b).toBeGreaterThan(6000); expect(b).toBeLessThan(6800)
  expect(voicedSpan(new Float32Array(3200))).toEqual([0, 3200])
  const T = 60, hidden = Float32Array.from({ length: T * 2 }, (_, i) => (i % 2 ? 1 : i / 2))
  const x = pool(hidden, T, 2, [a, b])
  expect(x).toHaveLength(SEGMENTS * 2)
  for (let s = 1; s < SEGMENTS; s++) expect(x[s * 2]).toBeGreaterThan(x[s * 2 - 2])
  expect(x[1]).toBeCloseTo(1)
  expect([...pool(hidden, 5, 2, [90000, 99999])].every(Number.isFinite)).toBe(true)
  expect([...extraOutput('ab')]).toEqual([0x3a, 6, 0x62, 4, 0x0a, 2, 97, 98])
})

test('個人化分類器學會各音，並找出不一致的錄音', () => {
  const D = 60
  let seed = 1
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - .5
  const center = new Map(KANA.map((x) => [x.phones.join(' '), Array.from({ length: D }, rnd)]))
  const make = (x: typeof KANA[number]) => Float32Array.from(center.get(x.phones.join(' '))!, (v) => v + rnd() * .2)
  const clips: VoiceClip[] = [1, 2, 3].flatMap((round) => KANA.map((x) => ({ key: `${round}-${x.kana}`, round, kana: x.kana, at: 0, wav: new Uint8Array(), x: make(x) })))
  const model = trainVoice(clips.map((c) => ({ phones: k(c.kana).phones.join(' '), x: c.x })))
  expect(model.classes).toHaveLength(68) // お／を、じ／ぢ、ず／づ 同音
  for (const x of KANA) expect(judgeVoice(model, x, make(x)).accepted, x.kana).toBe(true)
  expect(judgeVoice(model, k('ろ'), make(k('の')))).toMatchObject({ accepted: false, heard: 'no' })
  expect(checkVoice(clips)).toEqual({ accepted: 213, total: 213, unstable: [] })
  clips.find((c) => c.key === '2-ろ')!.x = make(k('の'))
  expect(checkVoice(clips).unstable.map((u) => u.kana)).toContain('ろ')
})

test('只錄完清音的校正仍可使用，濁音整組錄完才加入', () => {
  const clips = (set: typeof KANA) => [1, 2, 3].flatMap((round) => set.map((x): VoiceClip => ({ key: `${round}-${x.kana}`, round, kana: x.kana, at: 0, wav: new Uint8Array(), x: Float32Array.from([x.kana.charCodeAt(0), round]) })))
  const seion = clips(SETS.seion), dakuon = clips(SETS.dakuon)
  expect(seion).toHaveLength(138); expect(dakuon).toHaveLength(69)
  expect(usableClips(seion)).toHaveLength(138)
  expect(usableClips([...dakuon.slice(1), ...seion])).toHaveLength(138)
  expect(usableClips([...dakuon, ...seion])).toHaveLength(207)
  expect(usableClips([...dakuon, ...seion.slice(1)])).toHaveLength(0)
  const m = trainVoice(seion.map((c) => ({ phones: k(c.kana).phones.join(' '), x: c.x })))
  expect(knows(m, k('か'))).toBe(true); expect(knows(m, k('が'))).toBe(false)
  const both = trainVoice([...seion, ...dakuon].map((c) => ({ phones: k(c.kana).phones.join(' '), x: c.x })))
  for (const x of KANA) expect(knows(both, x), x.kana).toBe(true)
})

test('每天的紀錄依本地日期彙整', () => {
  const at = (d: number, h: number) => new Date(2026, 0, d, h).getTime()
  const d = daily([res('あ', 500, 0, 'passed', at(1, 23)), res('い', 900, 1, 'passed', at(2, 0)), res('う', 700, 0, 'passed', at(2, 9))])
  expect(d.map((x) => [x.date, x.total, x.rate, x.medianMs])).toEqual([['2026-01-02', 2, .5, 700], ['2026-01-01', 1, 1, 500]])
})

test('備份可還原、不重複，並拒絕無關檔案', () => {
  const a = res('あ', 500, 0, 'passed', 1), b = res('ア', 500, 0, 'passed', 2)
  expect(mergeLog([a], exportLog([a, b]))).toEqual({ log: [a, b], added: 1 })
  expect(mergeLog([a], JSON.stringify({ app: 'kana-reflex', results: [{ ...b, face: '<b>' }, null, { ...b, at: 'x' }] })).added).toBe(0)
  const h = { ...a, misses: 1, heard: ['no'] }
  expect(mergeLog([], exportLog([h])).log).toEqual([h])
  expect(() => mergeLog([], '{"trials":[]}')).toThrow('不是練習紀錄檔')
  expect(() => mergeLog([], 'x')).toThrow('不是練習紀錄檔')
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
