import { useEffect, useRef, useState } from 'react'
import { Microphone } from './audio/microphone'
import { listenFor, loadEngine } from './engines/listen'
import { knows } from './engines/voice'
import { saveClip } from './clips'
import { buildDeck, buildWeakDeck } from './deck'
import { loadLog, saveResult } from './log'
import { activeVoiceModel } from './voiceProfile'
import { REVEAL_AFTER, summarizeRound, type Card, type CardResult, type Mode } from './practice'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
type Feedback = 'listening' | 'checking' | 'right' | 'wrong'
interface View { card: Card; index: number; total: number; misses: number; heard: string; feedback: Feedback }

export function micError(e: Error) {
  if (e.name === 'NotAllowedError') return '麥克風權限被拒絕，請在瀏覽器設定中允許'
  if (e.name === 'NotFoundError') return '找不到麥克風'
  return `發生錯誤：${e.message}`
}

export function Practice({ mode, weakOnly, onExit }: { mode: Mode; weakOnly: boolean; onExit: () => void }) {
  const [round, setRound] = useState(0)
  const [status, setStatus] = useState('開啟麥克風…')
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState<View | null>(null)
  const [results, setResults] = useState<CardResult[] | null>(null)
  const stop = useRef<() => void>(() => {})
  const act = useRef<(a: 'skipped' | 'override') => void>(() => {})

  useEffect(() => {
    const ctl = new AbortController()
    let disposed = false
    stop.current = () => ctl.abort()
    // 切到背景時收音會中斷，也不該繼續開著麥克風
    const onHide = () => { if (document.hidden) ctl.abort() }

    async function run() {
      let mic: Microphone | null = null
      let lock: { release(): Promise<void> } | null = null
      const done: CardResult[] = []
      try {
        mic = await Microphone.open()
        const engine = await loadEngine((s) => { if (!disposed) setStatus(s) })
        const model = await activeVoiceModel()
        if (disposed) return
        document.addEventListener('visibilitychange', onHide)
        lock = await (navigator as any).wakeLock?.request('screen').catch(() => null)
        const deck = (weakOnly ? buildWeakDeck : buildDeck)(mode, loadLog())
        if (!deck.length) { setStatus('目前沒有需要加強的字'); return }
        void navigator.storage?.persist?.() // 降低瀏覽器自動清掉紀錄的機會
        for (let i = 0; i < deck.length && !ctl.signal.aborted; i++) {
          const r = await playCard(deck[i], i, deck.length, mic, engine, model && knows(model, deck[i].kana) ? model : null)
          if (!r) break
          done.push(r)
          saveResult(r)
        }
        if (!disposed) setResults(done)
      } catch (e) {
        if (!disposed) { setStatus(micError(e as Error)); setFailed(true); setView(null) }
      } finally {
        document.removeEventListener('visibilitychange', onHide)
        mic?.close()
        void lock?.release()
      }
    }

    async function playCard(card: Card, i: number, total: number, mic: Microphone, engine: Awaited<ReturnType<typeof loadEngine>>, voice: Awaited<ReturnType<typeof activeVoiceModel>>): Promise<CardResult | null> {
      const one = new AbortController()
      const relay = () => one.abort()
      ctl.signal.addEventListener('abort', relay)
      let action: 'skipped' | 'override' | null = null
      act.current = (a) => { action = a; one.abort() }
      let misses = 0
      let last: { clip: Float32Array; heard: string; margin: number | null } | null = null
      const mistakes: string[] = []
      let reactionMs: number | null = null
      const show = (feedback: Feedback, heard = '') =>
        setView({ card, index: i + 1, total, misses, heard, feedback })
      const result = (outcome: CardResult['outcome']): CardResult =>
        ({ face: card.face, kana: card.kana.kana, misses, outcome, reactionMs, at: Date.now(), ...(mistakes.length ? { heard: mistakes } : {}), ...(voice ? { voice: true } : {}) })
      try {
        show('listening')
        const shownAt = performance.now()
        let heard = ''
        for (;;) {
          const r = await listenFor(card.kana, mic, engine, one.signal, { onHeard: () => show('checking', heard), voice })
          if (!r) {
            if (!action || ctl.signal.aborted) return null
            const done = result(action)
            // 使用者說念對了，代表最後這段是 app 誤判，留下來供調校
            if (action === 'override' && last)
              saveClip({ face: done.face, kana: done.kana, heard: last.heard, margin: last.margin, at: done.at, voice: !!voice }, last.clip)
                .catch(() => {}) // 無痕模式或空間不足時仍可練習
            return done
          }
          // 只有第一次開口才反映「看到就念出來」的速度
          reactionMs ??= Math.max(0, Math.round(r.seg.startMs - shownAt))
          if (r.verdict.accepted) {
            show('right')
            await mic.tone('right')
            await wait(150)
            return result('passed')
          }
          misses++
          heard = r.verdict.heard
          mistakes.push(heard)
          last = { clip: r.seg.clip, heard, margin: r.verdict.margin }
          show('wrong', heard)
          // 提示音播完才繼續收音，避免被當成使用者的聲音
          await mic.tone('wrong')
          if (!one.signal.aborted) show('listening', heard)
        }
      } finally { ctl.signal.removeEventListener('abort', relay) }
    }

    void run()
    return () => { disposed = true; ctl.abort() }
  }, [mode, weakOnly, round])

  if (results) return (
    <Summary results={results} onExit={onExit} onAgain={() => { setResults(null); setView(null); setStatus('開啟麥克風…'); setRound((n) => n + 1) }} />
  )

  if (!view) return (
    <main className="drill center">
      <p className="status" role={failed ? 'alert' : 'status'}>{status}</p>
      <button className="fit" onClick={onExit}>返回</button>
    </main>
  )

  const { card, misses, feedback, heard } = view
  const reveal = misses >= REVEAL_AFTER
  const message = { listening: misses ? '再念一次' : '請念出來', checking: '判斷中…', right: '正確', wrong: '不對，再念一次' }[feedback]
  return (
    <main className={`drill ${feedback}`}>
      <div className="top">
        <span>{view.index} / {view.total}</span>
        <button className="plain" onClick={() => stop.current()}>結束</button>
      </div>
      <progress value={view.index - 1} max={view.total} aria-label="練習進度" />
      <div className="card" lang="ja">{card.face}<small lang="en">{reveal ? card.kana.romaji : '\u00a0'}</small></div>
      <p className="status" aria-live="polite">{message}</p>
      <p className="last">{misses > 0 && heard && `剛才聽到的像「${heard}」`}</p>
      <div className="row">
        <button onClick={() => act.current('skipped')}>跳過</button>
        <button disabled={misses === 0} onClick={() => act.current('override')}>我念對了</button>
      </div>
    </main>
  )
}

function Summary({ results, onAgain, onExit }: { results: CardResult[]; onAgain: () => void; onExit: () => void }) {
  const s = summarizeRound(results)
  return (
    <main>
      <h1>{s.total ? '練習結果' : '這次沒有完成任何字卡'}</h1>
      {s.total > 0 && <>
        <dl className="two">
          <div><dt>一次就念對</dt><dd>{s.firstTry} / {s.total}</dd></div>
          <div><dt>反應時間</dt><dd>{s.medianMs === null ? '—' : `${(s.medianMs / 1000).toFixed(1)} 秒`}</dd></div>
        </dl>
        <h2>需要加強</h2>
        {s.missed.length ? (
          <ul className="missed">{s.missed.map((r) => (
            <li key={r.at + r.face}><b lang="ja">{r.face}</b><small>{r.outcome === 'skipped' ? '跳過' : `錯 ${r.misses} 次`}</small></li>
          ))}</ul>
        ) : <p>全部一次念對。</p>}
      </>}
      <button className="primary" onClick={onAgain}>再練一輪</button>
      <div className="row"><button onClick={onExit}>回首頁</button></div>
    </main>
  )
}
