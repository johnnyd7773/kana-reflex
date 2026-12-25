import { useState } from 'react'
import { Calibration } from './Calibration'
import { Lab } from './Lab'
import { MODES, type Mode } from './practice'
import { Progress } from './Progress'
import { Practice } from './PracticeScreen'

const STORE = 'practice-mode'

export function App() {
  const [screen, setScreen] = useState<'home' | 'practice' | 'weak' | 'progress' | 'voice' | 'lab'>('home')
  const [mode, setMode] = useState<Mode>(() => {
    const saved = localStorage.getItem(STORE)
    return MODES.find((m) => m.id === saved)?.id ?? 'hiragana'
  })
  const home = () => setScreen('home')

  const choose = (m: Mode) => { setMode(m); localStorage.setItem(STORE, m) }

  if (screen === 'practice' || screen === 'weak') return <Practice mode={mode} weakOnly={screen === 'weak'} onExit={home} />
  if (screen === 'progress') return <Progress initial={mode} onExit={home} onWeak={(m) => { choose(m); setScreen('weak') }} />
  if (screen === 'voice') return <Calibration onExit={home} />
  if (screen === 'lab') return <Lab onExit={home} />
  return (
    <main className="home">
      <h1>假名反射</h1>
      <p>看到字卡就直接念出來，念對會自動換下一張。不熟的字會更常出現。</p>
      <fieldset className="modes">
        <legend>練習內容</legend>
        {MODES.map((m) => (
          <label key={m.id}>
            <input type="radio" name="mode" checked={mode === m.id} onChange={() => choose(m.id)} />
            <b lang="ja">{m.sample}</b><span>{m.name}</span>
          </label>
        ))}
      </fieldset>
      <button className="primary" onClick={() => setScreen('practice')}>開始練習（46 張）</button>
      <div className="row"><button onClick={() => setScreen('progress')}>熟練度與紀錄</button><button onClick={() => setScreen('voice')}>聲音校正</button></div>
      <p className="note">需要使用麥克風。聲音只在這支裝置上判斷，不會上傳；按「我念對了」時，會在裝置上留下那段錄音，供改善辨識使用。第一次使用會下載 123 MB 的辨識模型，建議連上 Wi-Fi。</p>
      <button className="plain" onClick={() => setScreen('lab')}>辨識測試</button>
    </main>
  )
}
