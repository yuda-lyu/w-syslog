# 狀態(現況)

本檔記當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).更新:2026-11-30(sw740).

- 套件:`w-syslog`(基於 pino 之 Node.js 日誌輸出器,依日或時分檔儲存);`package.json` 版本 1.0.77(本輪未改版、未發布,`dist/` 與 `docs/` 由發布列重建,本輪未動,故 `dist/` 尚不含 R23 之統計)。
- 發布與建置腳本:`toolg/` 依 dspec〈自有套件之發布與建置腳本〉標準寫法——`addVersion.mjs`、`modifyReadme.mjs`、`cleanFolder.mjs`(`cleanFolder('dist')`、`cleanFolder('docs')`)、`gDistRollup.mjs`(`'./src'`、`'./dist'`,選項寫於本檔)。無 `distRollupOpt.mjs`;`script.txt` 由使用者維護。

## 功能與規則對照

| 功能 | 規則帳本 | 測試檔 | 狀態 |
|---|---|---|---|
| 各使用方式載入並寫出(U1~U9) | R1~R5、R7、R16 | `test/unit-bundle.test.mjs`、`test/unit-basic.test.mjs` | 已套 |
| formatter 解析(含被下游打包) | R4、R13 | `test/unit-resolveFormatter.test.mjs`、`test/unit-pathchars.test.mjs` | 已套 |
| 建置產物(dist 三支 umd、external) | R5、R7 | `test/unit-bundle.test.mjs` 之「建置(R5)」「建置(R7)」(副本並指定 cwd 執行 `toolg/gDistRollup.mjs`) | 已套 |
| log 資料夾與寫檔失敗政策、`writeError` 事件 | R8、R12、R14、R15、R17、R19 | `test/unit-fdLog.test.mjs` | 已套 |
| `clear()` 與行程結束之生命週期 | R9、R10、R11、R12 | `test/unit-lifecycle.test.mjs`、`test/unit-clear.test.mjs` | 已套 |
| 自動清理(首次延後、clear 即停)、numKeep | R20 | `test/unit-cleanLogs.test.mjs` | 已套 |
| timeZone 檔名 | R12 | `test/unit-timeZone.test.mjs` | 已套 |
| 文件規則(clear 後呼叫之兩時段) | R21 | 無專屬測試 | 已套 |
| 範例與測試以 wsemi 列舉 log 資料夾須明示層數(wsemi 1.9.80 起) | R22 | `test/unit-basic.test.mjs`、`test/unit-clear.test.mjs` | 已套(5 處皆 `{ levelLimit: 1 }`;`src/` 執行碼 0 處) |
| 本輪統計 `getStats()`、`resetStats()`(各級計數、依 event 計數、最近之 fatal/error 紀錄;`opt.statsKeep`、`opt.statsIgnoreEvents`;msg 與 event 遮憑證與截斷) | R23 | `test/unit-stats.test.mjs` | 已套(2026-11-30 sw740,使用端提議 Gitea #244;純新增,未呼叫者行為與寫出內容不變) |

## 測試

- `npm test`(`mocha --parallel "test/*.test.mjs" --timeout 180000`):2026-11-30 sw740 改後 83 案(改前 57 案 + 新增 `unit-stats` 26 案)。
- 最近一次驗證:2026-11-30(本機 Windows、wsemi 1.9.86):全套 83 案全數通過、0 略過;`unit-stats` 以鏡像根對 HEAD 之 `src` 跑為 0 通過 26 失敗(`getStats` 不存在或斷言失敗,無一案於舊碼綠);R23 變異 53 項、51 項轉紅、2 項存活為等價或防禦性(規則帳本 R23);新舊對拍(同一行程、同一劇本、同一假時鐘)輸出樹與事件全同。

## 已知缺口與待辦

- 已知限制 K1~K13 見規則帳本 §四(文件化、不修;K11~K13 屬 R23:printf 插值不還原、物件存取器多讀一次、`'(other)'` 併計)。
- R23 之 dead(transport 致命出錯)後仍計數,以「統計先於 `ev.emit` 與 dead 判斷」之順序案間接證明,未能以真實 transport 致命出錯直接重現。
- 無未完成之規則;無待辦。
