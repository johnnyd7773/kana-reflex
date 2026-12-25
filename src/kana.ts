export interface Kana { kana: string; romaji: string; phones: string[] }

const rows: [string, string][] = [
  ['', 'あいうえお'], ['k', 'かきくけこ'], ['s', 'さしすせそ'], ['t', 'たちつてと'], ['n', 'なにぬねの'],
  ['h', 'はひふへほ'], ['m', 'まみむめも'], ['r', 'らりるれろ'],
]
// [羅馬字, 模型音素]
const special: Record<string, [string, string]> = {
  し: ['shi', 'sh i'], ち: ['chi', 'ch i'], つ: ['tsu', 'ts u'], ふ: ['fu', 'f u'],
}

export const KANA: Kana[] = [
  ...rows.flatMap(([c, chars]) => [...chars].map((kana, i) => {
    const v = 'aiueo'[i]
    const [romaji, phones] = special[kana] ?? [c + v, c ? `${c} ${v}` : v]
    return { kana, romaji, phones: phones.split(' ') }
  })),
  { kana: 'や', romaji: 'ya', phones: ['y', 'a'] },
  { kana: 'ゆ', romaji: 'yu', phones: ['y', 'u'] },
  { kana: 'よ', romaji: 'yo', phones: ['y', 'o'] },
  { kana: 'わ', romaji: 'wa', phones: ['w', 'a'] },
  { kana: 'を', romaji: 'o', phones: ['o'] },
  { kana: 'ん', romaji: 'n', phones: ['N'] },
]

/** お／を 等同音字視為相同 */
export const sameSound = (a: Kana, b: Kana) => a.phones.join() === b.phones.join()

export function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
