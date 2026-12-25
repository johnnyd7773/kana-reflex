import { KANA } from './kana'
import { toKatakana, type CardResult } from './practice'

const STORE = 'practice-log'
const KEEP = 20000

const FACES = new Set(KANA.flatMap((k) => [k.kana, toKatakana(k.kana)]))
const isResult = (r: any): r is CardResult =>
  !!r && FACES.has(r.face) && KANA.some((k) => k.kana === r.kana) && Number.isInteger(r.misses) && r.misses >= 0
  && ['passed', 'override', 'skipped'].includes(r.outcome)
  && (r.reactionMs === null || (Number.isFinite(r.reactionMs) && r.reactionMs >= 0)) && Number.isFinite(r.at)
  && (r.heard === undefined || (Array.isArray(r.heard) && r.heard.every((h: unknown) => typeof h === 'string')))

const clean = (x: unknown): CardResult[] => (Array.isArray(x) ? x.filter(isResult) : [])

export function loadLog(): CardResult[] {
  try { return clean(JSON.parse(localStorage.getItem(STORE) ?? '[]')) } catch { return [] }
}

function store(log: CardResult[]) { localStorage.setItem(STORE, JSON.stringify(log.slice(-KEEP))) }

export function saveResult(r: CardResult) {
  try { store([...loadLog(), r]) } catch { /* 無痕模式或空間不足時仍可練習 */ }
}

export const exportLog = (log: CardResult[]) => JSON.stringify({ app: 'kana-reflex', version: 1, results: log })

/** 合併備份與現有紀錄，重複的只留一筆 */
export function mergeLog(current: CardResult[], text: string): { log: CardResult[]; added: number } {
  let data: any
  try { data = JSON.parse(text) } catch { throw new Error('這不是練習紀錄檔') }
  if (data?.app !== 'kana-reflex' || !Array.isArray(data.results)) throw new Error('這不是練習紀錄檔')
  const key = (r: CardResult) => `${r.at}|${r.face}`
  const all = new Map(current.map((r) => [key(r), r]))
  for (const r of clean(data.results)) if (!all.has(key(r))) all.set(key(r), r)
  return { log: [...all.values()].sort((a, b) => a.at - b.at), added: all.size - current.length }
}

export function importLog(text: string): number {
  const { log, added } = mergeLog(loadLog(), text)
  store(log)
  return added
}
