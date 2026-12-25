import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import mjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url'
import { buildInput, rank } from './ctc'

const MODEL_URL = 'https://huggingface.co/mnaoizyyy/charsiu-js-models/resolve/d22b7e9b99d5fb2bed3e10fa8014917c2a4403dd/japanese-hubert-base-phoneme-ctc/model_quantized.onnx'
const CACHE = 'phoneme-model-v1'

let session: ort.InferenceSession

async function fetchModel(): Promise<Uint8Array> {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(MODEL_URL)
  if (hit) return new Uint8Array(await hit.arrayBuffer())
  const res = await fetch(MODEL_URL)
  if (!res.ok || !res.body) throw new Error(`模型下載失敗（${res.status}）`)
  const total = Number(res.headers.get('content-length')) || 122970180
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let got = 0
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    got += value.length
    postMessage({ type: 'progress', value: got / total })
  }
  const blob = new Blob(chunks)
  // 空間不足時仍可使用，只是下次要重新下載
  await cache.put(MODEL_URL, new Response(blob)).catch(() => {})
  return new Uint8Array(await blob.arrayBuffer())
}

async function load() {
  // 執行緒必須從獨立檔案啟動，否則會重複載入這支 worker 而卡死
  ort.env.wasm.wasmPaths = {
    wasm: new URL(wasmUrl, self.location.href).href,
    mjs: new URL(mjsUrl, self.location.href).href,
  }
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
  session = await ort.InferenceSession.create(await fetchModel())
  await infer(new Float32Array(8000)) // 暖機，避免第一題特別慢
  postMessage({ type: 'ready', threads: ort.env.wasm.numThreads })
}

async function infer(clip: Float32Array) {
  const x = buildInput(clip)
  const out = await session.run({ input_values: new ort.Tensor('float32', x, [1, x.length]) })
  const { data, dims } = out.logits
  return rank(data as Float32Array, dims[1], dims[2])
}

async function handle(e: MessageEvent) {
  try {
    if (e.data.type === 'load') await load()
    else postMessage({ type: 'result', id: e.data.id, ranked: await infer(e.data.clip) })
  } catch (err) {
    postMessage({ type: 'error', id: e.data.id, message: String(err) })
  }
}

// 預判可能與正式判斷重疊，依序處理避免同時使用同一個 session
let queue = Promise.resolve()
self.onmessage = (e: MessageEvent) => { queue = queue.then(() => handle(e)) }
