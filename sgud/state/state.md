# 狀態(現況)

本檔記當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).更新:2026-12-01(sl789).

- 套件:`w-syslog`(基於 pino 之 Node.js 日誌輸出器,依日或時分檔儲存);`package.json` 版本 1.0.81(本輪未改版、未發布);相依 `wsemi` 已升 `^1.9.91`(2026-12-01 sl789)。`dist/` 與 `docs/` 由發布列重建,本輪未動(`dist/` 已含 R23,內嵌當時發布所用之 wsemi;`rd.int` 與 wsemi 1.9.91 之 `getOptReader` 於下次發布重建時才進入 `dist/`)。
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
| 本輪統計 `getStats()`、`resetStats()`(各級計數、依 event 計數、最近之 fatal/error 紀錄;`opt.statsKeep`、`opt.statsIgnoreEvents`;msg 與 event 遮憑證與截斷) | R23 | `test/unit-stats.test.mjs` | 已套(2026-11-30 sw740,使用端提議 Gitea #244;純新增,未呼叫者行為與寫出內容不變);2026-12-01 sl789:`statsKeep` 改以 wsemi `rd.int` 讀取(等價改寫),opt 之讀法隨 wsemi 1.9.91 改為只讀一般物件之自有屬性(V4)、讀取拋錯於 debug 時亦警告(V11) |

## 測試

- `npm test`(`mocha --parallel "test/*.test.mjs" --timeout 180000`):2026-12-01 sl789 改後 85 案(`unit-stats` 由 26 案增為 28 案:V4、V11/K9 各 1 案)。
- 最近一次驗證:2026-12-01(本機 Windows、wsemi 1.9.91):全套 85 案全數通過、0 略過;新增 2 案以鏡像根(HEAD 之 `src` + wsemi 1.9.90)跑皆轉紅;`rd.int` 一行之變異 5 項、4 項轉紅、1 項(改回不轉換之 `rd`)為等價(隨機對拍差異 0,規則帳本 R23)。

## 已知缺口與待辦

- 已知限制 K1~K13 見規則帳本 §四(文件化、不修;K11~K13 屬 R23:printf 插值不還原、物件存取器多讀一次、`'(other)'` 併計)。
- R23 之 dead(transport 致命出錯)後仍計數,以「統計先於 `ev.emit` 與 dead 判斷」之順序案間接證明,未能以真實 transport 致命出錯直接重現。
- `opt.fdLog`、`opt.interval`、`opt.numKeep`、`opt.timeZone` 仍以 lodash `get` 讀取(既有行為,規則帳本 R23 規則六「讀法不動」):會讀繼承之鍵與非一般物件之 opt,與 dspec〈輸入參數之檢測機制〉V4(2026-11-30 裁示丙)不一致;是否改經 `getOptReader`(`fdLog` 決定寫入目標,屬 K3 例外而應以 `rd.strict` 讀,無效即拋錯,為行為改變)待使用者裁示(2026-12-01 sl789 提出)。
- 無未完成之規則;除上列待裁示外無待辦。
