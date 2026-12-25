// GitHub Pages 不能設定回應標頭，由這裡補上跨來源隔離，讓模型可用多執行緒
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  if (new URL(e.request.url).origin !== self.location.origin) return
  e.respondWith(fetch(e.request).then((res) => {
    if (res.status === 0 || res.type === 'opaqueredirect') return res
    const headers = new Headers(res.headers)
    headers.set('Cross-Origin-Opener-Policy', 'same-origin')
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
    headers.set('Cross-Origin-Resource-Policy', 'same-origin')
    const empty = [204, 205, 304].includes(res.status)
    return new Response(empty ? null : res.body, { status: res.status, statusText: res.statusText, headers })
  }))
})
