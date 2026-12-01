# 狀態(現況)

本檔記當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).更新:2026-12-02(sl795).

- 套件:`w-syslog`(基於 pino 之 Node.js 日誌輸出器,依日或時分檔儲存);`package.json` 版本 1.0.84(本輪未改版、未發布);相依 `wsemi` `^1.9.93`(已裝 1.9.93,與 `npm view wsemi version` 同,無須升級)。`dist/` 與 `docs/` 由發布列重建,本輪未動(`dist/` 內嵌上次發布時之 wsemi 與碼;R23 之 `rd.int`、R24 之 `getOptReader` 讀法於下次發布重建時才進入 `dist/`)。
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
| 本輪統計 `getStats()`、`resetStats()`(各級計數、依 event 計數、最近之 fatal/error 紀錄;`opt.statsKeep`、`opt.statsIgnoreEvents`;msg 與 event 遮憑證與截斷) | R23 | `test/unit-stats.test.mjs` | 已套(2026-11-30 sw740,使用端提議 Gitea #244;純新增;2026-12-01 sl789:`statsKeep` 改 `rd.int`) |
| opt 之各鍵經 wsemi `getOptReader` 讀取(2026-12-02 sl795,第 795 項):`fdLog`、`timeZone`、`numKeep` 為嚴格鍵(給了而無效即同步拋 V19 固定訊息、先於任何寫入;opt 非一般物件亦拒);`interval`、`clear` 之 `timeLimit` 依 K3(改用預設,debug 警告);繼承之鍵不讀 | R24(取代 R23 規則六「既有四鍵讀法不動」) | `test/unit-opt.test.mjs`(14 案)、`test/unit-lifecycle.test.mjs`(R12 案)、`test/unit-stats.test.mjs`(V4 案) | 已套(行為改變見規則帳本 §五與 README〈Breaking changes〉;有效輸入不變);2026-12-02 sl795b(主控裁定乙):`fdLog` 不可建立之訊息改為固定詞彙加系統錯誤碼、不帶路徑(`test/unit-fdLog.test.mjs` 2 案) |

## 測試

- `npm test`(`mocha --parallel "test/*.test.mjs" --timeout 180000`):2026-12-02 sl795b 改後 101 案(sl795 新增 `unit-opt` 14 案,`unit-lifecycle` 之 R12 案、`unit-stats` 之 V4 案改寫;sl795b 於 `unit-fdLog` 新增 2 案)。
- 最近一次驗證:2026-12-02 sl795b(本機 Windows、wsemi 1.9.93):全套 101 案全數通過、0 略過(單次);新增 2 案(fdLog 不可建立之固定訊息)於修前碼(鏡像根)2/2 紅;`msgCreateFail` 之變異 6 項,5 項轉紅、1 項(錯誤碼格式守門之防禦性分支)等價(Node 之 134 個 errno 名稱皆符合格式)。sl795 之驗證:全套 99 案全數通過;`unit-opt` 另連跑 5 次皆 14/14;eslint(改動之 4 檔)0 項;自有套件濫用掃描 必修 0、待判讀 0。新案以鏡像根(HEAD 之 `src`)跑 14 紅 2 綠(2 綠為有效輸入不變之案);變異 17 項(鏡像副本逐項改壞 `src/WSyslog.mjs` 後跑 `--grep R24` 之 3 檔)16 項轉紅、M7(`numKeep` 不經 `cint`)存活為等價(196,366 個有效數字字串、1,570,928 次比較差異 0);L3 新舊對拍 58 案有效輸入差異 0(工具以三種變異驗過)。未做:另一種配置(發布包解開目錄)之全套重跑——依本輪任務書全套只跑一次。

## 已知缺口與待辦

- 已知限制 K1~K13 見規則帳本 §四(文件化、不修;K11~K13 屬 R23)。
- R23 之 dead(transport 致命出錯)後仍計數,以「統計先於 `ev.emit` 與 dead 判斷」之順序案間接證明,未能以真實 transport 致命出錯直接重現。
- 2026-12-02 sl795 之兩項待裁示已由主控裁定(sl795b):①`fdLog` 不可建立之訊息改為固定詞彙加系統錯誤碼、不帶路徑(已改,R24 規則五);②`interval` 維持一般鍵(K3,無效改用 `'day'`、debug 警告;分檔粒度只影響檔案切分、不改變紀錄內容)。
- 無未完成之規則;無待辦。
