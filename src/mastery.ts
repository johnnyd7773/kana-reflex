import { firstTry, summarizeRound, type CardResult } from './practice'

/** new：沒練過；weak：不熟；learning：進步中；mastered：熟練 */
export type Level = 'new' | 'weak' | 'learning' | 'mastered'
export const LEVELS: { id: Level; name: string }[] = [
  { id: 'new', name: '沒練過' }, { id: 'weak', name: '不熟' }, { id: 'learning', name: '進步中' }, { id: 'mastered', name: '熟練' },
]

const FAST = 1200, SLOW = 2500 // 從看到字卡到開口（毫秒）
const RECENT = 5               // 只看最近幾次，進步後才能很快脫離弱項
const MIN_FOR_MASTERED = 3

function points(r: CardResult) {
  if (!firstTry(r)) return 0
  if (r.reactionMs === null || r.reactionMs <= FAST) return 1
  return r.reactionMs <= SLOW ? 0.7 : 0.4
}

export interface Mastery { face: string; level: Level; score: number; count: number; firstTryRate: number | null; medianMs: number | null }

/** results 需依時間由舊到新 */
export function mastery(face: string, results: CardResult[]): Mastery {
  const recent = results.slice(-RECENT)
  let sum = 0, weight = 0
  recent.forEach((r, i) => { sum += points(r) * (i + 1); weight += i + 1 }) // 越新的權重越高
  const score = weight ? sum / weight : 0
  const level = !recent.length ? 'new' : score < 0.6 ? 'weak' : score >= 0.85 && recent.length >= MIN_FOR_MASTERED ? 'mastered' : 'learning'
  const s = summarizeRound(recent)
  return { face, level, score, count: results.length, firstTryRate: recent.length ? s.firstTry / s.total : null, medianMs: s.medianMs }
}

export function masteryOf(faces: string[], log: CardResult[]): Map<string, Mastery> {
  const by = new Map<string, CardResult[]>(faces.map((f) => [f, []]))
  for (const r of log) by.get(r.face)?.push(r)
  return new Map([...by].map(([f, rs]) => [f, mastery(f, rs)]))
}

/** 練過但還沒熟練的字，最弱的在前 */
export const weakest = (all: Iterable<Mastery>, n = 10) =>
  [...all].filter((m) => m.level === 'weak' || m.level === 'learning')
    .sort((a, b) => a.score - b.score || (b.medianMs ?? 0) - (a.medianMs ?? 0)).slice(0, n)

export interface Day { date: string; total: number; rate: number; medianMs: number | null }

export function daily(log: CardResult[]): Day[] {
  const by = new Map<string, CardResult[]>()
  for (const r of log) {
    const d = new Date(r.at)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    by.set(key, [...(by.get(key) ?? []), r])
  }
  return [...by].map(([date, rs]) => { const s = summarizeRound(rs); return { date, total: s.total, rate: s.firstTry / s.total, medianMs: s.medianMs } })
    .sort((a, b) => b.date.localeCompare(a.date))
}
