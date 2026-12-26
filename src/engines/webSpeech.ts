import { KANA, type Kana } from '../kana'

// 單音常被轉成同音漢字；只列出讀音就是該單音的常見字
const KANJI: Record<string, string> = {
  い: '胃井位', う: '鵜', え: '絵柄江', お: '尾緒', か: '蚊課可', き: '木気黄樹機', く: '九区句苦', け: '毛', こ: '子個粉',
  さ: '差', し: '四死市詩氏', す: '酢巣', せ: '背瀬', た: '田他', ち: '血地千', つ: '津', て: '手', と: '戸都',
  な: '名菜', に: '二荷', ね: '根値', の: '野', は: '歯葉', ひ: '火日', ふ: '麩', へ: '屁', ほ: '帆穂',
  ま: '間', み: '実身', む: '無', め: '目芽', も: '藻', や: '矢', ゆ: '湯', よ: '夜世', ろ: '炉', わ: '輪和', ん: '',
  が: '我画蛾', ぎ: '義', ぐ: '具', ご: '五語碁', ざ: '座', じ: '字時地痔', ず: '図', ど: '度', び: '美', ぶ: '部', ば: '場',
}

export function matches(text: string, target: Kana): boolean {
  let t = text.trim().normalize('NFKC').toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s。、．,.!！?？ー〜っ]/g, '')
  if (t.length > 1 && [...t].every((c) => c === t[0])) t = t[0] // 「ああ」→「あ」
  const small: Record<string, string> = { ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お' }
  t = small[t] ?? t
  const accepted = KANA.filter((k) => k.phones.join() === target.phones.join())
  return accepted.some((k) => t === k.kana || t === k.romaji || (t.length === 1 && !!KANJI[k.kana]?.includes(t)))
}

export interface SpeechHeard { alternatives: string[]; speechStart: number; speechEnd: number; error?: string }

const Ctor = () => (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition
export const webSpeechAvailable = () => !!Ctor()

export function listenWebSpeech(signal: AbortSignal): Promise<SpeechHeard> {
  return new Promise((resolve) => {
    const r = new (Ctor())()
    r.lang = 'ja-JP'
    r.maxAlternatives = 10
    const heard: SpeechHeard = { alternatives: [], speechStart: 0, speechEnd: 0 }
    const abort = () => r.abort()
    r.onspeechstart = () => { heard.speechStart = performance.now() }
    r.onspeechend = () => { heard.speechEnd = performance.now() }
    r.onresult = (e: any) => { heard.alternatives = Array.from(e.results[0] as ArrayLike<any>, (a) => a.transcript); r.stop() }
    r.onerror = (e: any) => { heard.error = e.error }
    r.onend = () => { signal.removeEventListener('abort', abort); resolve(heard) }
    signal.addEventListener('abort', abort)
    r.start()
  })
}
