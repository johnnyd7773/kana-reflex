// Windows 上的 Node 24.11.1 用 fs.rmSync 遞迴刪除會無聲崩潰，因此逐一刪除
import { existsSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

function clean(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    e.isDirectory() ? clean(p) : unlinkSync(p)
  }
  rmdirSync(dir)
}
const dist = fileURLToPath(new URL('../dist', import.meta.url))
if (existsSync(dist)) clean(dist)
