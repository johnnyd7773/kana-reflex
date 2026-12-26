# 假名反射

看到假名就直接念出來的日文練習 app，以手機為主。

目前可練習 46 個清音、20 個濁音和 5 個半濁音，分成平假名、片假名、混合三種模式：

- 念對自動換下一張，念錯有提示音，可以繼續念。
- 連錯 3 次會顯示讀音，也可以跳過，或在 app 誤判時按「我念對了」。
- 念錯、跳過或反應慢的字會更常出現，連續快速念對後再減少。
- 「熟練度與紀錄」有 50 音熟練度圖、最弱的字、每天的紀錄，並可匯出、匯入備份。
- 「聲音校正」：跟著示範音念 3 輪（清音先錄，濁音和半濁音可之後補錄），在裝置上訓練出專屬的辨識，錄音不會上傳。
- 按「我念對了」會在裝置上留下被誤判的錄音（不會上傳），可在「熟練度與紀錄」匯出或刪除。
- 首頁的「辨識測試」可以測量辨識準確率，並匯出錄音供調校。

線上版：<https://johnnyd7773.github.io/kana-reflex/>

<img src="docs/qr.png" width="180" alt="線上版網址的 QR code">

## 執行

需要 Node.js 22 以上。

```sh
npm install
npm run dev        # 電腦：http://localhost:5173
npm run dev:phone  # 手機：掃描終端機顯示的 QR code（需同一個 Wi-Fi）
npm test
npm run build
```

Windows 也可以直接雙擊 `start.bat` 啟動手機模式。

`dev:phone` 使用自簽憑證，手機第一次開啟會出現安全警告。手機瀏覽器只允許在 HTTPS 下使用麥克風。

## 辨識方式

- **音素模型**（練習時使用）：在裝置上執行，錄音不會上傳。首次使用會從 Hugging Face 下載約 123 MB。
- **瀏覽器內建**（只用於測試比較）：使用 Web Speech API，聲音可能會送到瀏覽器廠商的伺服器。

## 過關標準

| 項目 | 目標 |
|---|---|
| 念對被接受 | 95% 以上 |
| 念錯被抓到 | 90% 以上 |
| 判斷時間 | 0.5 秒以內 |

## 使用的模型

[japanese-hubert-base-phoneme-ctc](https://huggingface.co/prj-beatrice/japanese-hubert-base-phoneme-ctc)（Apache-2.0），使用 [charsiu-js 的 INT8 ONNX 版本](https://huggingface.co/mnaoizyyy/charsiu-js-models)。

## 部署

推送到 `main` 後，GitHub Actions 會自動測試、建置並部署到 GitHub Pages。Pages 無法設定模型多執行緒所需的標頭，因此由 `public/sw.js` 補上。
