import { useEffect, useMemo, useRef, useState } from 'react'
import { countClips, deleteClips, loadClips, zipClips } from './clips'
import { cardsOf } from './deck'
import { download } from './download'
import { exportLog, importLog, loadLog } from './log'
import { daily, LEVELS, masteryOf, weakest, type Mastery } from './mastery'
import type { Mode } from './practice'

const sec = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(1)} 秒`)
const pct = (x: number | null) => (x === null ? '—' : `${Math.round(x * 100)}%`)
const COLS: Record<string, number> = { a: 1, i: 2, u: 3, e: 4, o: 5 }

export function Progress({ initial, onExit, onWeak }: { initial: Mode; onExit: () => void; onWeak: (m: Mode) => void }) {
  const [script, setScript] = useState<Mode>(initial === 'katakana' ? 'katakana' : 'hiragana')
  const [log, setLog] = useState(loadLog)
  const [picked, setPicked] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [showAll, setShowAll] = useState(false)
  const file = useRef<HTMLInputElement>(null)

  const cards = useMemo(() => cardsOf(script), [script])
  const all = useMemo(() => masteryOf(cards.map((c) => c.face), log), [cards, log])
  const weak = weakest(all.values())
  const days = useMemo(() => daily(log), [log])
  const detail = picked ? all.get(picked) : undefined
  const count = (id: string) => [...all.values()].filter((m) => m.level === id).length

  const [clips, setClips] = useState(0)
  const [clipMessage, setClipMessage] = useState('')
  const refreshClips = () => countClips().then(setClips, () => setClipMessage('這個瀏覽器無法保存錄音'))
  useEffect(() => { void refreshClips() }, [])

  async function saveClips() {
    try { download(zipClips(await loadClips()), 'kana-clips.zip', 'application/zip') }
    catch { setClipMessage('匯出失敗，請再試一次') }
  }

  async function clearClips() {
    if (!confirm(`刪除這 ${clips} 段錄音？刪除後無法復原。`)) return
    try { await deleteClips(); setClipMessage('已刪除') } catch { setClipMessage('刪除失敗，請再試一次') }
    void refreshClips()
  }

  const save = () => download(exportLog(log), 'kana-practice.json', 'application/json')

  async function restore(f: File | undefined) {
    if (!f) return
    try {
      const added = importLog(await f.text())
      setLog(loadLog())
      setMessage(added ? `已加入 ${added} 筆紀錄` : '沒有新的紀錄')
    } catch (e) { setMessage(`匯入失敗：${(e as Error).message}`) }
    if (file.current) file.current.value = ''
  }

  let row = 0
  return (
    <main>
      <button className="plain" onClick={onExit}>← 返回</button>
      <h1>熟練度</h1>
      <div className="tabs" role="group" aria-label="假名種類">
        {(['hiragana', 'katakana'] as const).map((s) => (
          <button key={s} aria-pressed={script === s} onClick={() => { setScript(s); setPicked(null) }}>{s === 'hiragana' ? '平假名' : '片假名'}</button>
        ))}
      </div>
      <ul className="legend">
        {LEVELS.map((l) => <li key={l.id}><i className={l.id} />{l.name} {count(l.id)}</li>)}
      </ul>
      <div className="grid" lang="ja">
        {cards.map((c) => {
          const r = c.kana.romaji
          const single = c.kana.kana === 'ん'
          if (r.endsWith('a') || single) row++
          const m = all.get(c.face)!
          return (
            <button key={c.face} className={m.level} style={{ gridRow: row, gridColumn: single ? 1 : COLS[r.at(-1)!] }}
              aria-pressed={picked === c.face} aria-label={`${c.face}，${LEVELS.find((l) => l.id === m.level)!.name}`}
              onClick={() => setPicked(picked === c.face ? null : c.face)}>{c.face}</button>
          )
        })}
      </div>
      <p className="detail" aria-live="polite">{detail ? <Detail m={detail} romaji={cards.find((c) => c.face === detail.face)!.kana.romaji} /> : '點一個字看詳細紀錄'}</p>

      <h2>最弱的字</h2>
      {weak.length ? <>
        <ol className="missed">{weak.map((m) => (
          <li key={m.face}><b lang="ja">{m.face}</b><small>念對 {pct(m.firstTryRate)}</small>{m.medianMs !== null && <small>{sec(m.medianMs)}</small>}</li>
        ))}</ol>
        <button className="primary" onClick={() => onWeak(script)}>加強這 {weak.length} 個字</button>
      </> : <p>{log.length ? '目前沒有弱項。' : '練習後就會列出最需要加強的字。'}</p>}

      <h2>每天的紀錄</h2>
      {days.length ? <>
        <table>
          <thead><tr><th scope="col">日期</th><th scope="col">張數</th><th scope="col">一次念對</th><th scope="col">反應時間</th></tr></thead>
          <tbody>{(showAll ? days : days.slice(0, 7)).map((d) => (
            <tr key={d.date}><th scope="row">{d.date.slice(5).replace('-', '/')}</th><td>{d.total}</td><td>{pct(d.rate)}</td><td>{sec(d.medianMs)}</td></tr>
          ))}</tbody>
        </table>
        {days.length > 7 && !showAll && <button className="plain" onClick={() => setShowAll(true)}>顯示全部 {days.length} 天</button>}
      </> : <p>還沒有練習紀錄。</p>}

      <h2>判錯的錄音</h2>
      <p>{clips ? `已保留 ${clips} 段。` : '目前沒有錄音。'}</p>
      <p className="note">練習時按「我念對了」，app 會留下你最後念的那一段，供改善辨識使用。錄音只存在這支裝置，不會上傳，最多保留 500 段。</p>
      <div className="row">
        <button disabled={!clips} onClick={() => void saveClips()}>匯出錄音</button>
        <button disabled={!clips} onClick={() => void clearClips()}>刪除錄音</button>
      </div>
      <p className="status" role="status">{clipMessage}</p>

      <h2>備份練習紀錄</h2>
      <p className="note">紀錄只存在這個瀏覽器。清除網站資料前，請先匯出。</p>
      <div className="row">
        <button disabled={!log.length} onClick={save}>匯出紀錄</button>
        <button onClick={() => file.current?.click()}>匯入紀錄</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => void restore(e.target.files?.[0])} />
      </div>
      <p className="status" role="status">{message}</p>
    </main>
  )
}

function Detail({ m, romaji }: { m: Mastery; romaji: string }) {
  if (!m.count) return <><b lang="ja">{m.face}</b>（{romaji}）還沒練過</>
  return <><b lang="ja">{m.face}</b>（{romaji}）練過 {m.count} 次。最近 5 次：一次念對 {pct(m.firstTryRate)}，反應 {sec(m.medianMs)}</>
}
