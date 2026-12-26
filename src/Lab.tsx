import { useEffect, useRef, useState } from 'react'
import { zipSync, strToU8 } from 'fflate'
import { KANA, sameSound, shuffle, type Kana } from './kana'
import { Microphone } from './audio/microphone'
import { encodeWav } from './audio/wav'
import { download } from './download'
import { listenFor, loadEngine } from './engines/listen'
import type { PhonemeEngine } from './engines/phoneme'
import { listenWebSpeech, matches, webSpeechAvailable } from './engines/webSpeech'
import { knows, type VoiceModel } from './engines/voice'
import { loadVoiceModel } from './voiceProfile'
import { summarize, type EngineId, type Task, type Trial } from './stats'

const STORE = 'm0-trials'
const NAMES: Record<EngineId, string> = { voice: '聲音校正', phoneme: '音素模型（通用）', webspeech: '瀏覽器內建' }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`)

function loadTrials(): Trial[] {
  try { return JSON.parse(localStorage.getItem(STORE) ?? '[]') } catch { return [] }
}

interface Card { target: Kana; spoken: Kana; index: number; total: number }

export function Lab({ onExit }: { onExit: () => void }) {
  const [trials, setTrials] = useState(loadTrials)
  const [engine, setEngine] = useState<EngineId>('phoneme')
  const [task, setTask] = useState<Task>('correct')
  const [status, setStatus] = useState('')
  const [card, setCard] = useState<Card | null>(null)
  const [last, setLast] = useState<Trial | null>(null)
  const [busy, setBusy] = useState(false)
  const [voice, setVoice] = useState<VoiceModel | null>(null)
  useEffect(() => { void loadVoiceModel().then((v) => { setVoice(v); if (v) setEngine('voice') }) }, [])
  // 聲音校正只測已錄過的音
  const pool = KANA.filter((k) => engine !== 'voice' || (voice && knows(voice, k)))
  const phoneme = useRef<PhonemeEngine | null>(null)
  const run = useRef<AbortController | null>(null)
  const skip = useRef<AbortController | null>(null)
  const clips = useRef<Record<string, Uint8Array>>({})
  const [clipCount, setClipCount] = useState(0)

  useEffect(() => localStorage.setItem(STORE, JSON.stringify(trials)), [trials])

  async function start() {
    const ctl = new AbortController()
    run.current = ctl
    setBusy(true)
    setLast(null)
    let mic: Microphone | null = null
    let lock: { release(): Promise<void> } | null = null
    try {
      if (engine !== 'webspeech') {
        setStatus('開啟麥克風…')
        mic = await Microphone.open()
        phoneme.current = await loadEngine(setStatus)
      }
      lock = await (navigator as any).wakeLock?.request('screen').catch(() => null)
      const deck = shuffle(pool)
      for (let i = 0; i < deck.length && !ctl.signal.aborted; i++) {
        const target = deck[i]
        const spoken = task === 'correct' ? target : shuffle(pool.filter((k) => !sameSound(k, target)))[0]
        setCard({ target, spoken, index: i + 1, total: deck.length })
        setStatus('請念出來')
        const one = new AbortController()
        skip.current = one
        const stop = () => one.abort()
        ctl.signal.addEventListener('abort', stop)
        const trial = await attempt(target, spoken, mic, one.signal)
        ctl.signal.removeEventListener('abort', stop)
        if (!trial) { if (!ctl.signal.aborted) await wait(300); continue }
        setTrials((t) => [...t, trial])
        setLast(trial)
        setStatus('')
        await wait(700)
      }
      setStatus(ctl.signal.aborted ? '已停止' : '這一輪完成')
    } catch (e) {
      const err = e as Error
      setStatus(err.name === 'NotAllowedError' ? '麥克風權限被拒絕，請在瀏覽器設定中允許' : `發生錯誤：${err.message}`)
    } finally {
      mic?.close()
      void lock?.release()
      setCard(null)
      setBusy(false)
    }
  }

  async function attempt(target: Kana, spoken: Kana, mic: Microphone | null, signal: AbortSignal): Promise<Trial | null> {
    const base = { engine, task, target: target.kana, spoken: spoken.kana, at: Date.now() }
    if (mic) {
      const r = await listenFor(target, mic, phoneme.current!, signal, { onHeard: () => setStatus('判斷中…'), voice: engine === 'voice' ? voice : null })
      if (!r) return null
      const { seg, verdict } = r
      const latencyMs = Math.round(performance.now() - seg.endMs)
      clips.current[`${base.at}_${spoken.romaji}.wav`] = encodeWav(seg.clip)
      setClipCount(Object.keys(clips.current).length)
      return {
        ...base, latencyMs, accepted: verdict.accepted, heard: verdict.heard,
        margin: verdict.margin === null ? null : Math.round(verdict.margin * 100) / 100,
      }
    }
    const h = await listenWebSpeech(signal)
    if (signal.aborted) return null
    // 權限、網路等問題不是辨識失敗，不能算進成績
    if (h.error && h.error !== 'no-speech') throw new Error(`瀏覽器語音辨識：${h.error}`)
    // 完全沒開口就不計分；有開口但沒辨識結果則算失敗
    if (!h.alternatives.length && !h.speechStart) return null
    return {
      ...base, accepted: h.alternatives.some((t) => matches(t, target)),
      heard: h.alternatives.slice(0, 3).join('／') || '（沒有結果）',
      latencyMs: h.speechEnd ? Math.round(performance.now() - h.speechEnd) : null, margin: null,
    }
  }

  function exportZip() {
    const files = { 'trials.json': strToU8(JSON.stringify({ userAgent: navigator.userAgent, trials }, null, 1)), ...clips.current }
    download(zipSync(files, { level: 1 }) as Uint8Array<ArrayBuffer>, 'kana-lab.zip', 'application/zip')
  }

  function clearAll() {
    if (!confirm('清除所有測試成績和錄音？')) return
    setTrials([]); clips.current = {}; setClipCount(0); setLast(null)
  }

  if (card) {
    const good = last && last.accepted === (last.task === 'correct')
    return (
      <main className="drill">
        <div className="top"><span>{card.index} / {card.total}</span><span>{NAMES[engine]}</span></div>
        {task === 'wrong' && <p className="hint">故意念錯：題目是「{card.target.kana}」，請念下面這個</p>}
        <div className="card" lang="ja">{card.spoken.kana}<small>{card.spoken.romaji}</small></div>
        <p className="status" aria-live="polite">{status}</p>
        <p className={`last ${last ? (good ? 'ok' : 'bad') : ''}`}>
          {last && `上一題「${last.spoken}」聽成「${last.heard}」→ 判斷${good ? '正確' : '失誤'}${last.latencyMs === null ? '' : `，${last.latencyMs} 毫秒`}`}
        </p>
        <div className="row">
          <button onClick={() => skip.current?.abort()}>跳過</button>
          <button onClick={() => run.current?.abort()}>停止</button>
        </div>
      </main>
    )
  }

  return (
    <main>
      <button className="plain" disabled={busy} onClick={onExit}>← 返回</button>
      <h1>假名辨識測試</h1>
      <fieldset disabled={busy}>
        <legend>辨識方式</legend>
        {(['voice', 'phoneme', 'webspeech'] as const).map((id) => (
          <label key={id}>
            <input type="radio" name="engine" checked={engine === id} disabled={id === 'webspeech' ? !webSpeechAvailable() : id === 'voice' && !voice} onChange={() => setEngine(id)} />
            <span>{NAMES[id]}<small>{id === 'voice' ? (voice ? '用你的校正錄音判斷' : '完成聲音校正後才能使用') : id === 'phoneme' ? '在手機上判斷，首次需下載 123 MB' : webSpeechAvailable() ? '聲音可能會送到瀏覽器廠商的伺服器' : '這個瀏覽器不支援'}</small></span>
          </label>
        ))}
      </fieldset>
      <fieldset disabled={busy}>
        <legend>測試內容</legend>
        <label><input type="radio" name="task" checked={task === 'correct'} onChange={() => setTask('correct')} /><span>念對<small>照字卡念，看 app 會不會誤判你念錯</small></span></label>
        <label><input type="radio" name="task" checked={task === 'wrong'} onChange={() => setTask('wrong')} /><span>故意念錯<small>念另一個音，看 app 抓不抓得到</small></span></label>
      </fieldset>
      <button className="primary" disabled={busy} onClick={start}>{busy ? status : `開始（${pool.length} 題）`}</button>
      {!busy && status && <p className="status">{status}</p>}

      <h2>累計成績</h2>
      {(['voice', 'phoneme', 'webspeech'] as const).map((id) => {
        const s = summarize(trials, id)
        return (
          <section key={id}>
            <h3>{NAMES[id]}</h3>
            <dl>
              <div><dt>念對被接受</dt><dd>{pct(s.acceptRate)}</dd><small>{s.correct} 題・目標 95%</small></div>
              <div><dt>念錯被抓到</dt><dd>{pct(s.rejectRate)}</dd><small>{s.wrong} 題・目標 90%</small></div>
              <div><dt>判斷時間</dt><dd>{s.medianMs === null ? '—' : `${(s.medianMs / 1000).toFixed(1)}秒`}</dd><small>目標 0.5 秒</small></div>
            </dl>
            {s.missed.length > 0 && <p lang="ja">曾被誤判：{s.missed.join(' ')}</p>}
          </section>
        )
      })}
      <div className="row">
        <button disabled={busy || !trials.length} onClick={exportZip}>匯出成績與錄音</button>
        <button disabled={busy || !trials.length} onClick={clearAll}>清除</button>
      </div>
      <p className="note">
        {clipCount} 段錄音只暫存在這個頁面，關閉或重新整理就會消失，要保留請先匯出。
        {phoneme.current && ` 模型使用 ${phoneme.current.threads} 個執行緒。`}
      </p>
    </main>
  )
}
