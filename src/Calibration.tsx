import { useEffect, useRef, useState } from 'react'
import { Microphone } from './audio/microphone'
import { speakKana } from './audio/speak'
import { download } from './download'
import { judgeClip } from './engines/judge'
import { loadEngine } from './engines/listen'
import { shuffle, type Kana } from './kana'
import { micError } from './PracticeScreen'
import {
  checkVoice, clipsOf, deleteVoice, deleteVoiceClip, isComplete, isVoiceEnabled, loadVoiceClips, ROUNDS, saveVoiceClip, SETS, setVoiceEnabled,
  usableClips, zipVoice,
  type VoiceCheck, type VoiceClip,
} from './voiceProfile'

type Phase = 'demo' | 'listening' | 'checking' | 'doubt'
type Action = 'replay' | 'undo' | 'keep' | 'retry'
interface View { kana: Kana; round: number; done: number; total: number; phase: Phase; heard: string; canUndo: boolean; noDemo: boolean }

export function Calibration({ onExit }: { onExit: () => void }) {
  const [clips, setClips] = useState<VoiceClip[] | null>(null)
  const [check, setCheck] = useState<VoiceCheck | null>(null)
  const [enabled, setEnabled] = useState(isVoiceEnabled)
  const [view, setView] = useState<View | null>(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const run = useRef<AbortController | null>(null)
  const act = useRef<(a: Action) => void>(() => {})

  async function refresh() {
    try {
      const all = await loadVoiceClips()
      setClips(all)
      const usable = usableClips(all)
      setCheck(usable.length ? checkVoice(usable) : null)
    } catch { setClips([]); setStatus('這個瀏覽器無法保存錄音，因此不能校正') }
  }
  useEffect(() => { void refresh(); return () => run.current?.abort() }, [])

  async function start(set: Kana[]) {
    const total = ROUNDS * set.length
    const ctl = new AbortController()
    run.current = ctl
    const onHide = () => { if (document.hidden) ctl.abort() }
    let mic: Microphone | null = null
    let lock: { release(): Promise<void> } | null = null
    setBusy(true)
    setStatus('開啟麥克風…')
    try {
      mic = await Microphone.open()
      const engine = await loadEngine(setStatus)
      if (ctl.signal.aborted) return
      document.addEventListener('visibilitychange', onHide)
      lock = await (navigator as any).wakeLock?.request('screen').catch(() => null)
      void navigator.storage?.persist?.()
      const have = new Set((await loadVoiceClips()).map((c) => c.key))
      // 只錄還缺的，中斷後可以接著錄
      const todo = Array.from({ length: ROUNDS }, (_, r) => shuffle(set).map((kana) => ({ kana, round: r + 1 }))).flat()
        .filter((t) => !have.has(`${t.round}-${t.kana.kana}`))
      let done = total - todo.length
      let demo = true, noDemo = false
      for (let i = 0; i < todo.length && !ctl.signal.aborted;) {
        const { kana, round } = todo[i]
        const one = new AbortController()
        const relay = () => one.abort()
        ctl.signal.addEventListener('abort', relay)
        let action = null as Action | null
        let decide: (() => void) | null = null
        act.current = (a) => { action = a; if (decide) decide(); else one.abort() }
        const show = (phase: Phase, heard = '') => setView({ kana, round, done, total, phase, heard, canUndo: i > 0, noDemo })
        try {
          if (demo) { show('demo'); noDemo = !(await speakKana(kana.kana, one.signal)) && !one.signal.aborted }
          demo = true
          if (!one.signal.aborted) show('listening')
          const seg = one.signal.aborted ? null : await mic.next(one.signal)
          if (seg) {
            show('checking')
            const [x, ranked] = await Promise.all([engine.features(seg.clip), engine.recognize(seg.clip)])
            const v = judgeClip(ranked, kana, seg.clip)
            // 學到錯的音會讓之後都判錯，所以通用辨識不認得時先請使用者確認
            if (!one.signal.aborted && !v.accepted) {
              show('doubt', v.heard)
              await new Promise<void>((r) => { decide = r; one.signal.addEventListener('abort', () => r(), { once: true }) })
              decide = null
              if ((action as Action | null) !== 'keep') continue // 重念或暫停
            }
            if (!ctl.signal.aborted && (!action || action === 'keep')) {
              await saveVoiceClip(round, kana, seg.clip, x)
              done++; i++
              continue
            }
          }
          if (action === 'undo' && i > 0) {
            i--; done--
            await deleteVoiceClip(`${todo[i].round}-${todo[i].kana.kana}`)
          }
        } finally { ctl.signal.removeEventListener('abort', relay) }
      }
      setStatus(ctl.signal.aborted ? '進度已保存，可以隨時接著錄' : '校正完成')
      if (!ctl.signal.aborted) { setVoiceEnabled(true); setEnabled(true) }
    } catch (e) { setStatus(micError(e as Error)) } finally {
      document.removeEventListener('visibilitychange', onHide)
      mic?.close()
      void lock?.release()
      setView(null)
      setBusy(false)
      await refresh()
    }
  }

  async function redo(kana: string[]) {
    await Promise.all((clips ?? []).filter((c) => kana.includes(c.kana)).map((c) => deleteVoiceClip(c.key)))
    await refresh()
    void start(hasDakuon ? [...SETS.seion, ...SETS.dakuon] : SETS.seion)
  }

  async function clear() {
    if (!confirm('刪除所有校正錄音？之後會改回通用辨識，刪除後無法復原。')) return
    await deleteVoice(); setStatus('已刪除'); await refresh()
  }

  const all = clips ?? []
  const complete = isComplete(SETS.seion, all), hasDakuon = isComplete(SETS.dakuon, all)
  const startButton = (set: Kana[], label: string) => {
    const n = clipsOf(set, all).length
    return <button className="primary" disabled={busy || !clips} onClick={() => void start(set)}>{busy ? status : n ? `繼續（${n} / ${ROUNDS * set.length}）` : label}</button>
  }

  if (view) {
    const { kana, phase } = view
    const message = { demo: '聽示範…', listening: '請跟著念', checking: '處理中…', doubt: `聽起來像「${view.heard}」，確定念對了嗎？` }[phase]
    return (
      <main className={`drill ${phase}`}>
        <div className="top">
          <span>第 {view.round} 輪・{view.done + 1} / {view.total}</span>
          <button className="plain" onClick={() => run.current?.abort()}>暫停</button>
        </div>
        <progress value={view.done} max={view.total} aria-label="校正進度" />
        <div className="card" lang="ja">{kana.kana}<small lang="en">{kana.romaji}</small></div>
        <p className="status" aria-live="polite">{message}</p>
        <p className="last">{view.noDemo && '這支裝置沒有日文示範音，請照羅馬字念'}</p>
        {phase === 'doubt' ? (
          <div className="row">
            <button onClick={() => act.current('retry')}>重念</button>
            <button onClick={() => act.current('keep')}>確定，保留</button>
          </div>
        ) : (
          <div className="row">
            <button disabled={!view.canUndo || phase === 'checking'} onClick={() => act.current('undo')}>重錄上一個</button>
            <button disabled={phase !== 'listening' || view.noDemo} onClick={() => act.current('replay')}>再聽一次</button>
          </div>
        )}
      </main>
    )
  }

  const count = all.length
  return (
    <main>
      <button className="plain" onClick={onExit}>← 返回</button>
      <h1>聲音校正</h1>
      {!complete && <>
        <p>跟著示範音把 {SETS.seion.length} 個清音各念 {ROUNDS} 次，app 會學會你的聲音，判斷更準也更快。濁音和半濁音之後再補錄。</p>
        <ul>
          <li>找個安靜的地方，用平常練習的距離和音量念。</li>
          <li>先聽示範再念。念錯的音也會被學起來，錄壞了請按「重錄上一個」。</li>
          <li>共 {ROUNDS * SETS.seion.length} 次，可以隨時暫停，下次接著錄。</li>
        </ul>
        {startButton(SETS.seion, '開始校正')}
      </>}
      {!busy && status && <p className="status" role="status">{status}</p>}
      {complete && !hasDakuon && <>
        <h2>補錄濁音和半濁音</h2>
        <p>清音已校正。が、ざ、ぱ 這類的音目前使用通用辨識，比較容易判錯，補錄後才會用你的聲音判斷。</p>
        <p>共 {ROUNDS * SETS.dakuon.length} 次，可以隨時暫停。ぢ、づ 和 じ、ず 同音，不用另外錄。</p>
        {startButton(SETS.dakuon, '開始補錄')}
      </>}
      {complete && check && <>
        <label className="switch">
          <input type="checkbox" checked={enabled} onChange={(e) => { setVoiceEnabled(e.target.checked); setEnabled(e.target.checked) }} />
          <span>練習時使用我的聲音校正<small>關閉就改回通用辨識</small></span>
        </label>
        <h2>檢查結果</h2>
        <p>用其中兩輪辨識另一輪，{check.total} 段中有 {check.accepted} 段判對（{Math.round((check.accepted / check.total) * 100)}%）。</p>
        {check.unstable.length > 0 && <>
          <p>這些字每輪念法不太一致，或和別的音太接近，建議聽示範重錄：</p>
          <ul className="missed">{check.unstable.map((u) => (
            <li key={u.kana}><b lang="ja">{u.kana}</b><small>像 {[...new Set(u.heard)].join('、')}</small></li>
          ))}</ul>
          <button className="primary" disabled={busy} onClick={() => void redo(check.unstable.map((u) => u.kana))}>{busy ? status : `重錄這 ${check.unstable.length} 個字`}</button>
        </>}
      </>}
      <p className="note">錄音只存在這支裝置，不會上傳。</p>
      {count > 0 && <div className="row">
        <button disabled={busy} onClick={() => download(zipVoice(clips!), 'kana-voice.zip', 'application/zip')}>匯出校正錄音</button>
        <button disabled={busy} onClick={() => void clear()}>刪除校正</button>
      </div>}
    </main>
  )
}
