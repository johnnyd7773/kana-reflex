import { toKatakana } from '../practice'

async function japaneseVoice(): Promise<SpeechSynthesisVoice | undefined> {
  const synth = window.speechSynthesis
  if (!synth) return
  const find = () => synth.getVoices().find((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ja'))
  if (!synth.getVoices().length) {
    // 語音清單可能稍後才載入
    await new Promise<void>((r) => { synth.addEventListener('voiceschanged', () => r(), { once: true }); setTimeout(r, 1500) })
  }
  return find()
}

/** 用裝置內建的日文語音示範；沒有日文語音時回傳 false */
export async function speakKana(kana: string, signal: AbortSignal): Promise<boolean> {
  const voice = await japaneseVoice()
  if (!voice || signal.aborted) return false
  // 用片假名，避免「は」「へ」被當成助詞念成 wa、e
  const u = new SpeechSynthesisUtterance(toKatakana(kana))
  u.voice = voice; u.lang = voice.lang; u.rate = 0.85
  const ok = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 4000)
    const done = (r: boolean) => { clearTimeout(timer); signal.removeEventListener('abort', stop); resolve(r) }
    const stop = () => { speechSynthesis.cancel(); done(false) }
    u.onend = () => done(true); u.onerror = () => done(false)
    signal.addEventListener('abort', stop, { once: true })
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  })
  // 等喇叭餘音結束，避免把示範音錄進去
  await new Promise((r) => setTimeout(r, 300))
  return ok
}
