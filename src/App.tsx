import { useState } from 'react'
import { Lab } from './Lab'
import { MODES, type Mode } from './practice'
import { Practice } from './PracticeScreen'

const STORE = 'practice-mode'

export function App() {
  const [screen, setScreen] = useState<'home' | 'practice' | 'lab'>('home')
  const [mode, setMode] = useState<Mode>(() => {
    const saved = localStorage.getItem(STORE)
    return MODES.find((m) => m.id === saved)?.id ?? 'hiragana'
  })
  const home = () => setScreen('home')

  if (screen === 'practice') return <Practice mode={mode} onExit={home} />
  if (screen === 'lab') return <Lab onExit={home} />
  return (
    <main className="home">
      <h1>假名反射</h1>
      <p>看到字卡就直接念出來，念對會自動換下一張。</p>
      <fieldset className="modes">
        <legend>練習內容</legend>
        {MODES.map((m) => (
          <label key={m.id}>
            <input type="radio" name="mode" checked={mode === m.id} onChange={() => { setMode(m.id); localStorage.setItem(STORE, m.id) }} />
            <b lang="ja">{m.sample}</b><span>{m.name}</span>
          </label>
        ))}
      </fieldset>
      <button className="primary" onClick={() => setScreen('practice')}>開始練習（46 張）</button>
      <p className="note">需要使用麥克風。聲音只在這支裝置上判斷，不會上傳。第一次使用會下載 123 MB 的辨識模型，建議連上 Wi-Fi。</p>
      <button className="plain" onClick={() => setScreen('lab')}>辨識測試</button>
    </main>
  )
}
