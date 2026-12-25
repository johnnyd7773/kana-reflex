const KEY = 'isolation-reload'

/**
 * 主機沒有提供跨來源隔離標頭時（例如 GitHub Pages），改由 Service Worker 補上並重新載入一次。
 * 回傳 true 代表即將重新載入。任何一步失敗都照常使用，只是模型會以單執行緒執行。
 */
export async function ensureIsolation(): Promise<boolean> {
  if (window.crossOriginIsolated) { sessionStorage.removeItem(KEY); return false }
  if (!import.meta.env.PROD || !navigator.serviceWorker) return false
  try {
    if (sessionStorage.getItem(KEY)) return false // 已試過仍無效，避免無限重新載入
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
    const active = await Promise.race([
      navigator.serviceWorker.ready.then(() => true),
      new Promise<false>((r) => setTimeout(() => r(false), 5000)),
    ])
    if (!active) return false
    sessionStorage.setItem(KEY, '1')
    location.reload()
    return true
  } catch { return false }
}
