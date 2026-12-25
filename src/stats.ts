export type EngineId = 'webspeech' | 'phoneme' | 'voice'
export type Task = 'correct' | 'wrong'

export interface Trial {
  engine: EngineId
  task: Task
  target: string   // 判定用的假名
  spoken: string   // 請使用者念的假名
  accepted: boolean
  heard: string
  latencyMs: number | null // 念完到出結果
  margin: number | null    // 目標分數與最高分的差距，供事後調門檻
  at: number
}

export function summarize(trials: Trial[], engine: EngineId) {
  const mine = trials.filter((t) => t.engine === engine)
  const correct = mine.filter((t) => t.task === 'correct')
  const wrong = mine.filter((t) => t.task === 'wrong')
  const lat = mine.flatMap((t) => t.latencyMs ?? []).sort((a, b) => a - b)
  const rate = (n: number, d: number) => (d ? n / d : null)
  return {
    correct: correct.length,
    wrong: wrong.length,
    acceptRate: rate(correct.filter((t) => t.accepted).length, correct.length),
    rejectRate: rate(wrong.filter((t) => !t.accepted).length, wrong.length),
    medianMs: lat.length ? lat[Math.floor(lat.length / 2)] : null,
    missed: [...new Set(correct.filter((t) => !t.accepted).map((t) => t.target))],
  }
}
