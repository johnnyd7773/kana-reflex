const DB = 'kana-reflex'
export type StoreName = 'misjudged' | 'voice'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 2)
    r.onupgradeneeded = () => {
      const has = (n: StoreName) => r.result.objectStoreNames.contains(n)
      if (!has('misjudged')) r.result.createObjectStore('misjudged', { keyPath: 'id', autoIncrement: true })
      if (!has('voice')) r.result.createObjectStore('voice', { keyPath: 'key' })
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export async function run<T>(name: StoreName, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(name, mode)
      const req = work(tx.objectStore(name))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}
