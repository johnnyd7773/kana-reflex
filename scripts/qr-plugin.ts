import { encode } from 'uqr'
import type { Plugin } from 'vite'

/** 啟動後在終端機顯示手機用網址的 QR code */
export function qrPlugin(): Plugin {
  return {
    name: 'phone-qr',
    apply: 'serve',
    configureServer(server) {
      const printUrls = server.printUrls.bind(server)
      server.printUrls = () => {
        printUrls()
        const url = server.resolvedUrls?.network[0]
        if (!url) {
          console.log('\n  找不到區域網路位址，請確認電腦已連上 Wi-Fi\n')
          return
        }
        // 每個字元用「▄」的前景色與背景色表示上下兩格，尺寸只有一般畫法的一半
        const { data } = encode(url, { border: 2 })
        const rows: string[] = []
        for (let y = 0; y < data.length; y += 2) {
          const cells = data[y].map((top, x) => `\x1b[${top ? 40 : 107};${data[y + 1]?.[x] ? 30 : 97}m▄`)
          rows.push(`  ${cells.join('')}\x1b[0m`)
        }
        console.log(`\n${rows.join('\n')}\n\n  用手機相機掃描：${url}\n`)
      }
    },
  }
}
