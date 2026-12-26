export interface Kana { kana: string; romaji: string; phones: string[] }

type Row = [string, string]
const seion: Row[] = [
  ['', 'あいうえお'], ['k', 'かきくけこ'], ['s', 'さしすせそ'], ['t', 'たちつてと'], ['n', 'なにぬねの'],
  ['h', 'はひふへほ'], ['m', 'まみむめも'], ['y', 'や ゆ よ'], ['r', 'らりるれろ'],
]
const dakuon: Row[] = [['g', 'がぎぐげご'], ['z', 'ざじずぜぞ'], ['d', 'だぢづでど'], ['b', 'ばびぶべぼ'], ['p', 'ぱぴぷぺぽ']]
// [羅馬字, 模型音素]
const special: Record<string, [string, string]> = {
  じ: ['ji', 'j i'], ぢ: ['ji', 'j i'], づ: ['zu', 'z u'],
  し: ['shi', 'sh i'], ち: ['chi', 'ch i'], つ: ['tsu', 'ts u'], ふ: ['fu', 'f u'],
}

const expand = (rows: Row[]): Kana[] => rows.flatMap(([c, chars]) => [...chars].flatMap((kana, i) => {
  if (kana === ' ') return []
  const v = 'aiueo'[i]
  const [romaji, phones] = special[kana] ?? [c + v, c ? `${c} ${v}` : v]
  return [{ kana, romaji, phones: phones.split(' ') }]
}))

/** 46 個清音 */
export const SEION: Kana[] = [
  ...expand(seion),
  { kana: 'わ', romaji: 'wa', phones: ['w', 'a'] },
  { kana: 'を', romaji: 'o', phones: ['o'] },
  { kana: 'ん', romaji: 'n', phones: ['N'] },
]
/** 20 個濁音和 5 個半濁音 */
export const DAKUON: Kana[] = expand(dakuon)
export const KANA: Kana[] = [...SEION, ...DAKUON]

/** お／を、じ／ぢ、ず／づ 等同音字視為相同 */
export const sameSound = (a: Kana, b: Kana) => a.phones.join() === b.phones.join()

export function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
