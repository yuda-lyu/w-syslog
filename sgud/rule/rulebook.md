# 規則帳本

本檔為套件設計與開發階段之規則帳本,為要求程式碼須長成什麼樣,或由規格產出之測試(項目/說明/流程)有哪些,包含軸、單一擁有者、已知限制、破壞性變更紀錄,以及對應是哪些測試檔案或指令等,由agent自行編列、擴充與維護.

- 建立:2026-10-14(任務 20261014041244 run02);依據:主控任務資料夾內 run01 之審計回應 §10 之提案 R1~R16、主控複審 run01 之裁示(D-2 採 ④'、D-3 (c)、D-11 (a) 等)。
- 修訂:2026-10-14 run03,依主控複審 run02 之裁示,寫檔失敗與 transport 錯誤之事件由 `'error'` 改為 `writeError`(R8 規則三),新增 R19(事件一名一義)。
- 修訂:2026-10-14 run04,依主控複審 run03 之裁示,新增 R20(首次清理延後到 `WSyslog()` 回傳後、`clear()` 呼叫即停止自動清理)與 R21(clear 後呼叫 log 方法之兩個時段須於文件區分)。
- 修訂:2026-11-02 sys267,依 dspec〈自有套件之發布與建置腳本〉:撤除 `toolg/distRollupOpt.mjs`(選項寫回 `toolg/gDistRollup.mjs`),R7 由「共用設定」改為「測試以副本執行發布之建置腳本」;本檔不再立 toolg 寫法之規則,`toolg/` 依該 dspec。
- 修訂:2026-11-30 sw740,依使用端提議(Gitea #244)新增 R23(本輪統計 `getStats()`、`resetStats()` 與 `opt.statsKeep`、`opt.statsIgnoreEvents`);因 `src/WSyslog.mjs` 新增統計碼而位移,§三站點表之 `src/WSyslog.mjs` 行號已逐列重核。
- 修訂:2026-12-02 sl795(第 795 項,承 sl789 需裁示),依 dspec〈輸入參數之檢測機制〉(V4 丙、K3 與其例外、第 660 行〈寫入或刪除目標之路徑 opt 比照〉)新增 R24(`fdLog`、`timeZone`、`numKeep`、`interval` 與 `clear` 之 `timeLimit` 改經 wsemi `getOptReader`;前三者為嚴格鍵,給了而無效即同步拋錯);R12、R18、R23 規則六、§三、§三之一、§四、§五隨之同步;`src/WSyslog.mjs` 因而位移,§三站點表行號已逐列重核。
- 修訂:2026-12-02 sl795b,依主控裁定:`fdLog` 不可建立之訊息改為固定詞彙加系統錯誤碼、不帶路徑(R8 規則一、R24 規則五;`src/WSyslog.mjs` 新增 `msgCreateFail`,其後行號 +17/+18,§三逐列重核),移除 K14;`interval` 維持一般鍵(R24 規則一)。
- 修訂:2026-12-07 sl916(第 916 項,承 12-05 wsemi 下游盤查 SL1~SL16):日期鍵(log 檔名之日期與小時)由 dayjs＋utc、timezone 外掛改為 wsemi `datems2strTZ(Date.now(), timeZone)`／`datems2str(Date.now())`(指定時區用 Intl、系統時區用內建 Date 本地欄位,皆不經系統時區解析牆鐘字串,修系統時區有夏令時間而 `opt.timeZone` 相異時春季空窗那一小時之檔名偏 1 小時;R12 規則二);`isTimeZone` 改 `date2strTZ(0, v) !== ''`(SL6)、`numKeep` 改 `rd.strictInt`(SL2,R24 盤點之 `rd.strict(` 由 3 處改 2 處加 `rd.strictInt(` 1 處)、`msgCreateFail` 改 `getDiagBriefErr(...).errCode` 與 `fsExists`(SL4、SL3;錯誤碼取較嚴之白名單,R24 規則五)、`isPkgRoot` 改 `fsReadJson`(SL5)、formatter 回報之 message 改 `getErrorMessage`(SL7)、行內 `typeof` 判定改 `isstr`／`isestr`／`isfun`(SL8);§三站點行號逐列重核;`src/formatter.mjs` 移除 dayjs 三個 import(`package.json` 本就未列 dayjs,為 wsemi 之相依)。
- 修訂:2026-12-07 sl916b(第 916 項續,主控裁定①②):R23 規則三補「`Error` 物件為第 2 引數或 `msg` 值時,log 檔寫出與統計之 `msg` 一致,皆為其 `message` 字串」——`src/WSyslog.mjs` 新增 `errMsgText`(`toText` 之 Error 分支與寫出共用)與 pino 之 `serializers.msg`(`serializeMsg`),修寫出為 `{}` 之內容遺失;K14 由「待裁示之既有行為」改為已解決(§四、§五);README 範例輸出之作者主機名稱改為中性名稱(去識別,README、`g.mjs`、`src/WSyslog.mjs` JSDoc、生成之 `docs/`);`src/WSyslog.mjs` 行號 ≥101 者 +23,§三逐列重核。
- 修訂:2026-12-09 sl1209(第 1027 項):只改測試——R10 之筆數判準比照 R9(相依之 `end()` 放棄時 pending),同類之固定秒數判準兩處改為事件或完成路徑;新增 K15、K16(待裁示);`src/` 未動。
- 修訂:2026-12-09 sk1209(第 1029 項,承 K15、K16):新增 R25(行程結束時之可觀察性:固定之 stderr 訊息、寫檔失敗之同步補發);R8 新增規則五(寫入與結束回呼之失敗亦回報、每一內層串流只回報一次);R11 補確定性之觸發案;K15、K16 改為已處理(殘留限制見 §四);`src/WSyslog.mjs`、`src/formatter.mjs` 位移,§三行號逐列重核。同日外審後:R25 增規則五～七(stderr 單一出口、補發排在寫出之後、監聽器上限門檻),規則四改為逐次通報(最近 8 次),建立於 `'exit'` 內之實例納入規則二。
- 修訂:2026-12-09 sk1209b(第 1046 項):跟隨 wsemi 1.9.111 之 `fsReadJson` 去 BOM——R4 之「BOM 開頭」自判否之列移出、改為依去 BOM 後之內容判定,測試補 2 案;只改測試與文字(含 `test/unit-basic.test.mjs` 之 `clear()` 註解改為與實際保證相符),`src/` 未動。
- 盤點指令一律用 `git grep`(本機無 `rg` 執行檔);站點狀態:**已套 / 未套 / 刻意不套**(附理由)。
- 類別:**本套件在每一種使用方式下都能載入並正確寫出 log**(ESM 匯入 src、CJS `require` main、ESM 以套件名匯入、被下游以 w-package-tools rollupFile 打包),含 transport 目標檔解析、log 資料夾、`clear()`、行程結束之寫出、失敗時之表現。

## 一、使用方式之軸(測試須涵蓋)

| 代號 | 使用方式 | 對應測試 |
|---|---|---|
| U1 | ESM 相對匯入 `src/WSyslog.mjs` | 既有 `test/unit-*.test.mjs` |
| U2 | ESM 匯入 `w-syslog/src/WSyslog.mjs`(下游 `server/srLog.mjs` 之寫法) | `test/unit-bundle.test.mjs` |
| U3 | CJS `require('w-syslog/src/WSyslog.mjs')`(require(esm),Node ≥ 20.19/22.12) | `test/unit-bundle.test.mjs` |
| U4 | CJS `require('w-syslog')`(main → dist) | `test/unit-bundle.test.mjs` |
| U5 | ESM `import 'w-syslog'`(main → dist) | `test/unit-bundle.test.mjs` |
| U6 | repo 內相對 `require` 由目前 src 建出之 dist | `test/unit-bundle.test.mjs` |
| U7 | 下游 rollupFile(umd、runin browser、pino external,即四個 w-web-*) | `test/unit-bundle.test.mjs` |
| U8 | 同 U7 但 runin nodejs | `test/unit-bundle.test.mjs` |
| U9 | 下游把 pino 一併打包(browser 版)——不支援,須同步拋可讀錯誤 | `test/unit-bundle.test.mjs` |
| U10 | 下游把 pino 一併打包(node 版)——不支援(pino 官方 `docs/bundling.md:3`),**刻意不測**:失敗為非同步 worker 錯誤,依 R8 轉發 | — |
| U11 | 其他打包器(esbuild/webpack/pkg/ncc)、pnpm/Yarn PnP 佈局——合約外,**刻意不測**,README 註明 | — |

## 二、規則

### R1 會被打包之模組頂層不得宣告 `__filename`、`__dirname`

- 規則:含 `export` 前綴、逗號宣告串列、同名 function/class 皆不可。
- 理由:rollup 對 umd/cjs 以 `require('u'+'rl').pathToFileURL(__filename).href` 取代 `import.meta.url`,避讓名單不含 `__filename`(rollup 3.29.5 `dist/shared/rollup.js:13344-13351`、`:13385-13391`;上游 4.64.6 `MetaProperty.ts:152-159` 相同)。同名頂層宣告(本檔或同一 bundle 內任一模組)使載入即 TDZ;1.0.0~1.0.32 共 33 版 dist 皆因此無法載入。
- 盤點:`git grep -nE "^[[:space:]]*(export[[:space:]]+)?((let|const|var)[[:space:]]+([^=;]*=[^,;]*,[[:space:]]*|[A-Za-z0-9_$]+[[:space:]]*,[[:space:]]*)*|(function|class)[[:space:]]+)__(filename|dirname)([^A-Za-z0-9_$]|$)" -- src`
- 判準:0 筆。正則為輔,最終判準為 R7 之建置產物載入測試。
- 站點全集:`src/WSyslog.mjs`(修前 :15、:16)——狀態見 §三。
- 測試:`test/unit-bundle.test.mjs`「靜態: src 頂層無 __filename/__dirname 宣告」與各載入案。

### R2 不得使用 `import.meta` 之 url 以外屬性

- 理由:rollup 對 umd/cjs/iife 把 `import.meta.dirname/filename/resolve` 換成 `undefined`(3.29.5 `rollup.js:13362-13369`;4.64.6 `MetaProperty.ts:181-190`),`import.meta.resolve(...)` 變 `undefined(...)`。
- 盤點:`git grep -nP "^(?!\s*(//|\*)).*import\.meta\.(?!url\b)" -- src`(排除註解行)
- 判準:0 筆。
- 測試:`test/unit-bundle.test.mjs`「靜態: src 無 import.meta 之 url 以外屬性」。

### R3 由執行期位置推導檔案路徑之站點只有一處(單一擁有者)

- 規則:`import.meta.url` 只在 `src/WSyslog.mjs` 之 formatter 解析快取函式內使用(呼叫時才求值),解析邏輯在 `src/resolveFormatter.mjs`(以參數注入本模組路徑與 cwd,不自行讀 `import.meta`)。
- 盤點:`git grep --untracked -nP "^(?!\s*(//|\*)).*import\.meta\.url" -- src`(排除註解行;`--untracked` 使未提交之新檔亦被盤點)
- 判準:只命中 `src/WSyslog.mjs` 之一處(位於函式內,非頂層)。
- 測試:`test/unit-bundle.test.mjs`「靜態: import.meta.url 只在 WSyslog.mjs 一處」。

### R4 transport 目標(formatter)之解析順序與失敗訊息

- 規則:依序 (a) 本模組上一層為 w-syslog 套件根(以 wsemi `fsReadJson` 讀其 `package.json`〔2026-12-07 sl916 起;缺檔、無法讀取、非有效 JSON、JSON 非物件、`name` 缺或非字串或不全等於 `'w-syslog'` 者皆判為否;**BOM 開頭者依去 BOM 後之內容判定**〔2026-12-09 sk1209b,wsemi 1.9.111 起 `fsReadJson` 去掉檔首之 U+FEFF 再解析,與 Node `require` 讀 JSON 一致〕:去 BOM 後 `name` 為 `'w-syslog'` 者判為套件根,否則判否〕之 `name === 'w-syslog'`)→ `<根>/src/formatter.mjs`;(b) `createRequire(本模組路徑).resolve('w-syslog/src/formatter.mjs')`;(c) 同上以 `path.join(cwd, 'index.js')` 為基準;(d) 皆失敗 → 拋 Error,訊息含已試位置與「打包時 pino 須 external、w-syslog 須已安裝」之指引。
- 規則:首次 `WSyslog()` 時解析並快取;解析失敗不快取;不得於模組載入時解析。
- 理由:以自身套件名解析在本 repo 內必 `MODULE_NOT_FOUND`(無 `exports` 不能自我參照),故 (a) 必須在前;(a) 驗 name 以免下游 dist 旁恰有同名檔時誤用;(b)(c) 涵蓋被下游打包(本模組位置即下游 bundle)。
- 站點:`src/resolveFormatter.mjs`(新)、`src/WSyslog.mjs` 之呼叫與快取。
- 測試:`test/unit-resolveFormatter.test.mjs`(各分支與失敗訊息、載入時不解析、上一層 `package.json` 無法判為本套件之 14 種變體〔空檔、非 JSON、JSON 為 null/陣列/字串/數字、`name` 缺/為數字/null/陣列/含尾端空白/大小寫不同/為其他、`package.json` 為資料夾〕皆不採用同層之同名誘餌檔而改經 cwd 解析;BOM 開頭之兩案〔2026-12-09 sk1209b〕:BOM 開頭且 `name` 為 `w-syslog` 判為套件根〔`by` 為 `pkgRoot`、採用同層 `src/formatter.mjs`〕,BOM 開頭且 `name` 為其他判否〔同上改經 cwd 解析〕)。無法判定之 14 種變體於 SL5 改寫前後皆綠(行為保持之改寫,與 `JSON.parse`＋`try/catch` 之判定等價),屬回歸防線;原「BOM 開頭」變體於 wsemi 1.9.111 起不再判否(`fsReadJson` 去 BOM),已自該案移出並以上述兩案取代;其鑑別力以變異驗證(`isPkgRoot` 恆回 true 即轉紅;`fsReadJson` 不去 BOM 即 BOM 開頭且 `name` 為 `w-syslog` 案轉紅)。

### R5 pino 一律不被打包

- 規則:本套件 `toolg/gDistRollup.mjs` 之 external 含 `pino`;README 對下游明訂;`WSyslog()` 遇 `typeof pino.transport !== 'function'`(瀏覽器版 pino)同步拋可讀錯誤。
- 盤點:`git grep -n "'pino'" -- toolg/gDistRollup.mjs`(須在 external 陣列中)
- 測試:`test/unit-bundle.test.mjs`「建置(R5): pino 為 external」(副本執行 `toolg/gDistRollup.mjs` 後驗 `w-syslog.umd.js` 向外 `require("pino")`、dist 只向外引用內建模組與 pino)、「下游把 pino 打成瀏覽器版 → 同步拋」。

### R6 formatter 之 options 為跨版契約,只增不改

- 規則:`interval`、`fdLog`、`timeZone` 之名稱與語意不可改;新增欄位須可被舊 formatter 忽略。新增之 worker → 主緒事件名不可為 `'error'`(舊主緒無監聽時 EventEmitter 會拋)。
- 理由:下游 bundle 內嵌之主緒碼為建置當時之版本,formatter 則於執行期解析已安裝版;實測「新 bundle + 舊 formatter」可寫出(run01 `tmp/skew/app/`)。
- 盤點:`git grep -n "options:" -A 6 -- src/WSyslog.mjs`
- 測試:bundle 之舊版組合無專屬測試(由 R7 之 bundle 案間接涵蓋;刻意不另測)。主緒與 formatter 任一端為舊版時之回報與 stderr 由 `test/unit-exit.test.mjs` 之 K16(R6)二案驗(回報不帶 `text`;主緒未給或給容不下表頭之 `sabFail`)。

### R7 測試須含「由目前 src 建出之 bundle」之載入與落地,不得以 repo 內 `dist/` 代替

- 理由:repo 內 `dist/` 只在發布時重建(`script.txt:7`),直接 `require` 測到的是上一版產物;只驗「可載入」會誤判(只改名之變體可載入但約 0.1 秒後崩潰)。
- 規則:測試以副本(`package.json`、`src`、`toolg`,置於 `test/_tmp/<名>/`)並指定 cwd 為副本根,原樣執行發布之 `toolg/gDistRollup.mjs` 建出 dist,不另抽設定、不改寫 toolg(依 dspec〈自有套件之發布與建置腳本〉規則 4);建置產物之檢查(離開碼 0、無外部模組警告、產出檔名、external)寫在測試內;斷言一律含「log 檔內有該筆」。
- 測試:`test/unit-bundle.test.mjs`(建置(R5、R7)、U2~U9)、`test/unit-lifecycle.test.mjs`。`test/tools/kit.mjs` 之 `buildPkg` 為副本與 spawn 執行。

### R8 log 資料夾與寫檔失敗之政策(D-3 (c))

- 規則一:fdLog 於 `WSyslog()` 同步建立並驗證為資料夾(跟隨連結,R14),不成立即同步拋錯;訊息為固定詞彙加系統錯誤碼、不帶路徑(2026-12-02 sl795b 起;原 `w-syslog: can not create fdLog[<fdLog>]` 回顯路徑,違 dspec V20):`w-syslog: can not create fdLog (code ENOTDIR)`(2026-12-07 sl916 起碼取自 wsemi `getDiagBriefErr(<fsCreateFolder 回傳之 error>).errCode`,即其系統錯誤名與 Node 錯誤碼之白名單,白名單外者不附;原為 `error.code` 之格式判定 `^[A-Z][A-Z0-9_]{0,63}$`,較寬),路徑已存在而非資料夾(以 wsemi `fsExists` 判定)者 `… (exists and is not a folder)`,其餘無括號尾註。
- 規則二:formatter 切檔前確保資料夾存在;內層 `fs.WriteStream` 之 `'error'` 必有監聽——寫 stderr,並經 thread-stream 之 `{ code: 'EVENT' }` 協定(`thread-stream/README.md`〈Emit events〉)回報主緒;寫入回呼不把內層錯誤轉給外層 Writable(以免外層被 destroy、worker 隨之結束)。
- 規則三:**寫檔失敗不殺宿主**——主緒 transport 為唯一匯流點(formatter 外層 Writable 之錯誤會被 thread-stream worker 升級為主緒 `'error'`,`thread-stream/lib/worker.js:172-183`);主緒對 transport 之 `'error'` 與 formatter 回報事件皆有監聽,轉發為 `ev` 之 **`writeError`** 事件(payload 為 `Error`;eventemitter3 無人監聽時不拋)並寫 stderr;**不得轉發為 `'error'`**(`'error'` 為呼叫 `log.error()` 之等級事件,見 R19);transport 一旦致命出錯即停止再寫入 pino(避免每筆皆報錯)。(run02 曾轉發為 `'error'`,run03 依主控裁示改名;新行為未發布,非破壞性變更。)
- 規則四:**clear 完成後(transport `'close'` 之後)移除主緒之上述監聽**,使「clear 後再寫」維持殺宿主(屬誤用;`test/unit-clear.test.mjs` 之既有斷言)。
- 規則五(2026-12-09 sk1209,K16):內層串流之失敗**自寫入回呼(與 `final` 之 `end` 回呼)即回報**,不只靠 `'error'` 事件——fs 串流之 `'error'` 須待 fd 關閉後才發出,收尾(`clear()` 或行程退出)可早於它而使失敗永不回報。兩處經同一個 `reportOnce(s, err)`,**每一內層串流只回報一次**(毀損後尚未重開檔前之後續寫入亦各帶錯誤);重開檔後之再次失敗另行回報。回呼之錯誤一律不傳給外層 Writable(規則二)。盤點:`git grep -nE "reportOnce\(|report\(" -- src/formatter.mjs`(判準,不計註解:`report(` 定義外只在 `reportOnce` 內呼叫 1 處;`reportOnce(` 之呼叫恰 3 處——`'error'` 監聽、`write` 回呼、`final` 之 `end` 回呼)。
- 站點:`src/WSyslog.mjs`(fdLog 驗證、transport 監聽、wrap、clear)、`src/formatter.mjs`(切檔、內層 error、寫入與結束回呼、回報)。
- 測試:`test/unit-fdLog.test.mjs`(不可建立、資料夾被刪後切檔、資料夾被換成檔案後結束、寫檔失敗事件與存活、無人監聽仍存活)、`test/unit-clear.test.mjs`(clear 後再寫殺宿主)、`test/unit-exit.test.mjs`(K16 各案,見 R25)。

### R9 `clear()` 不得依賴 `log.flush(cb)` 或 transport 之 `ready`

- 理由:thread-stream 4.2.0 於 READY 前同步寫入 >~4MB(門檻非單調)時 READY 交握之等值等待永不成立(`thread-stream/index.js:175-178`),`flush(cb)` 經 `requestWorkerFlush` 等 ready(`:417-433`)而永不回呼;cur 之 clear 因此等滿 timeLimit 後崩潰。`end()` 不依賴 ready 且內含 flushSync(`:303-310`、`:540-583`)。
- 規則:收尾一律為「已 closed/destroyed 則立即收尾;否則 `once('close')` 後直接 `transport.end()`」;與 pino exit 掛勾同樣不依賴 ready(同語意之收尾路徑行為一致)。
- 盤點:`git grep --untracked -nP "^(?!\s*(//|\*)).*\.flush\(" -- src`(排除註解行;判準 0 筆)
- 測試:`test/unit-lifecycle.test.mjs`「READY 前大量寫入後 clear」(2 案,約 4.1MB、約 5.9MB)。**判準(2026-12-08 sl1015)不看牆鐘秒數**:clear 卡在 `flush(cb)`／`ready` 時只能由逾時分支結束,該分支必於 stderr 印 `w-syslog clear: timeout, worker terminated, some logs may be lost`(`src/WSyslog.mjs` 之逾時回呼);正常完成路徑(`transport.end()` → `'close'`)不印。故主斷言為「離開碼 0 且未被殺、stdout 有 `CLEAR-MS`(clear 已 resolve)、stderr 不含該註記、筆數完整」;`CLEAR-MS` 只附於失敗訊息供診斷,不作判準。筆數不是區分卡住之訊號(卡住之變異下資料已同步寫出,筆數仍完整)。**筆數完整受相依套件之上限約束**:thread-stream 之 `end()` 等 worker 消化至多 10 秒(`thread-stream/index.js:559-573`,每次 `Atomics.wait` 1 秒、第 10 次即 `destroy(stream, new Error('end() took too long (10s)'))`),機器過載使 worker 於 10 秒內消化不完約 4~6MB 時,clear 仍經 `'close'` 之正常路徑收尾(不印逾時註記),但資料遺失,stderr 印 `w-syslog transport error: Error: end() took too long (10s)`(負載實測:筆數 389~1328/14000,見 sl1015 報告)。此與舊牆鐘門檻(10 秒)偶發轉紅之耗時(實測 10379、10471、10745 ms,皆在 10 秒略上)吻合,推定為其成因(當時之 stderr 未保留,未直接證實;重現負載下 `CLEAR-MS` 12~13.6 秒且全數帶該標記)。故該標記出現時測試於斷言完「未經逾時分支、宿主存活、clear 已 resolve」後 `this.skip()`(pending,不計為通過)而不斷言筆數;標記不出現時筆數必須完整。子程序傳 `timeLimit: 30000` 作防卡死之寬鬆保護(約為全庫滿載實測最大值 10.7 秒之 3 倍,遠低於 clear 預設 60 秒與 `runNode` 之 90 秒殺行程上限;卡住時以逾時註記判紅,非以該值判紅)。該註記之存在由同檔 R11 兩案(`timeLimit: 1`)作正例佐證。

### R10 建立 transport 後立即 `unref()`

- 理由:pino 只在 `onReady` 內 unref(`pino/lib/transport.js:151-158`),ready 不成立時行程永不自然退出;pino 於 ready 前已掛之 exit 掛勾(`:149`、`:160-172`)仍負責補寫。
- 盤點:`git grep -n "transport.unref()" -- src`(判準 1 筆,緊接 `pino.transport(...)` 之後)
- 測試:`test/unit-lifecycle.test.mjs`「READY 前大量寫入後不 clear 自然結束」(約 5.9MB、20000 筆)。**判準(2026-12-09 sl1209)比照 R9**:主斷言為「未被殺(90 秒內自然退出;90 秒只作防卡死,同 R9 之 `runNode` 上限,不能自然退出之變異以此判紅)、離開碼 0」;相依之 `end()` 放棄(等 worker 消化至多 10 秒,同 R9 所述之上限)時筆數斷言以 `this.skip()` 略過(pending,不計為通過),否則筆數必須完整;各斷言訊息附子程序之 stderr。**與 R9 之差別:自然退出路徑之放棄不經 R8 之出口**——此路徑之 `end()` 由 pino 之 `'exit'` 掛勾呼叫,放棄時之 `'error'` 以 `setImmediate` 發出(`thread-stream/index.js:466-496`),行程已在退出,永不發出;R8 之 stderr 與 `writeError` 皆無,2026-12-09 sk1209 起改由 R25 之固定訊息告知(本案於放棄時斷言該訊息、完整時斷言其不出現)。修前實測(測試鏡像:令 formatter 每 100 筆停 100 毫秒):離開碼 0、未被殺、stderr 為空字串、筆數 7299~8499/20000。過載之判定不取自 R25 之訊息(不以被測物之輸出決定是否略過),改由子程序腳本(僅 natural 模式)包一層 `ThreadStream.prototype.end`:呼叫原函數後以 `fs.writeSync(2, …)` 同步寫出 `lc-child end(): ok` 或放棄之訊息;`lc-child end(): ` 之出現另作斷言(相依改版使退出路徑不經此 `end()` 時本案轉紅,而非靜默失去判別)。略過之條件限於 stderr 含 `lc-child end(): end() took too long`(觀察行之行首,不以他處出現之同字樣為準)。**刻意不略過者**:`flushSync` 之 10 秒逾時(`_flushSync took too long`)在退出掛勾內拋錯、離開碼非 0,本案照紅(其可觀察性不同,不是本判法所涵蓋之放棄);寫檔失敗所致之遺失(K16 型)不產生放棄訊息,筆數斷言照紅。**限制**:標記只表示 `end()` 放棄,不分原因(worker 病態緩慢之回歸亦呈 pending,同 R9);故過載下本案可能 pending,筆數完整性以低負載之執行為準。
- 同類(寫死之秒數或固定等待受機器負載影響)之判準,2026-12-09 一併改為事件或完成路徑:`test/unit-clear.test.mjs`「子程序寫300筆log後clear」(原 `ms < 20000`,改斷未被殺〔90 秒只作防卡死〕且 stderr 無逾時註記,卡住時由 clear 預設 60 秒之逾時分支印出);同檔壓測案與 clear 後再寫案補「未被殺」、壓測案另補逾時註記與 stderr(每實例 300 筆,不略過筆數);`test/unit-fdLog.test.mjs` 三案(原固定等 1500 毫秒後 `clear()`,改等 `writeError` 事件、20 秒為上限;見 K16;R19 案另保留 1500 毫秒,只作正常實例「不觸發 `writeError`」之否定觀察窗);`test/unit-lifecycle.test.mjs` R11 之 READY 後案(原固定等 500 毫秒充當 READY,改輪詢 transport 之 `ready` 並斷言其成立)。

### R11 任何 `worker.terminate()` 之前,主緒必已掛 `'error'` 監聽

- 理由:READY 後 terminate 令 worker 以 code 1 結束,ThreadStream 發 `'error'`(`thread-stream/index.js:211-221`),無人接即殺宿主。
- 規則:逾時分支於 stderr 註記「可能遺失」;R8 之監聽要到 `'close'` 後才移除,故 terminate 時必已掛著。
- 盤點:`git grep -n "terminate()" -- src`
- 測試:`test/unit-lifecycle.test.mjs`「clear 逾時(timeLimit=1)於 READY 前/後宿主存活」與「terminate 引發之 transport 錯誤由主緒監聽接住(worker 確定性卡住)」。後者(2026-12-09 sk1209)為本規則監聽之確定性守門:以 `test/fixtures/preload-ts-worker.mjs` 令 worker 收到訊息後停在無窮迴圈,主緒待其回報已卡住才寫入約 5MB 並 `clear({ timeLimit: 1 })`,terminate 必得 `'error'`(`the worker thread exited`);拿掉主緒之 `transport.on('error', …)` 時該案 10/10 轉紅(未處理之 `'error'` 殺宿主)。前兩案對同一改壞只是偶爾轉紅(同批 10 次:READY 前 5 次、READY 後 0 次),僅作逾時分支與存活之案。

### R12 可在主緒同步驗證之輸入一律於 `WSyslog()` 同步驗證

- 成員:timeZone(2026-12-02 起由 `isTimeZone` 於 `rd.strict` 讀取時驗證,訊息為 R24 之 V19 固定訊息、不帶輸入值;2026-12-07 sl916 起 `isTimeZone` 為 `date2strTZ(0, v) !== ''`〔wsemi 以 `Intl.DateTimeFormat('en-US', { timeZone })` 驗證,與 worker 內 `datems2strTZ` 為同一判準,接受者必建得出日期鍵〕)、fdLog 可建立(R8 規則一)、pino 為 node 版(R5)、formatter 可解析(R4)。
- 理由:無效 timeZone 原於 worker 內 RangeError 而殺宿主。
- 規則二(日期鍵,2026-12-07 sl916,12-05 wsemi 下游盤查 SL1):log 檔名之日期鍵(day 為 `YYYY-MM-DD`、hr 為 `YYYY-MM-DDTHH`)一律由時刻經 wsemi `datems2strTZ(Date.now(), timeZone)`(`opt.timeZone` 為非空字串時)或 `datems2str(Date.now())`(未給,取系統時區)取牆鐘字串後以 `strleft` 取前 10 或 13 碼;wsemi 兩函數由時刻取牆鐘欄位與偏移(指定時區以 Intl、系統時區以內建 Date 本地欄位),**皆不經系統時區解析牆鐘字串**,故檔名與系統時區及其夏令時間無關。理由:改前以 dayjs＋utc、timezone 外掛組鍵,外掛先以 Intl 取目標牆鐘字串再以 `new Date(字串)` 於系統時區解析以求偏移,目標牆鐘落於系統夏令空窗時(實測系統 `America/New_York`、`timeZone: 'Asia/Taipei'`,台北 2026-03-08 02:00~02:59:59.999 為系統 02:xx 之空窗)被往後推一小時,檔名由 `T02` 變 `T03`;其餘時刻(含秋季重複小時)改前改後相同。`timeZone` 無效而得空字串者(formatter 被直接以無效值呼叫,主緒已於 `WSyslog()` 驗證故不可達)拋 `w-syslog formatter: invalid timeZone`(不帶輸入值),不得以空鍵建出 `.log`。盤點:`git grep -n "dayjs" -- src`(判準:0 筆);`git grep -nE "datems2strTZ\(|datems2str\(" -- src`(判準:`src/formatter.mjs` 之 `getTimeKey` 各 1 處);`git grep -nE "new Date\(|Date\.now\(" -- src/formatter.mjs`(判準:`Date.now()` 1 處〔`getTimeKey`〕,`new Date(` 0 處)。
- 測試:`test/unit-lifecycle.test.mjs`「R12、R24: timeZone 無效時 WSyslog() 同步拋錯」、`test/unit-fdLog.test.mjs`「fdLog 不可建立同步拋」、`test/unit-opt.test.mjs`(timeZone 各種無效值)、`test/unit-timeZone.test.mjs`(真實時間之 2 案)、`test/unit-timeZoneDst.test.mjs`(規則二:子程序以 `env.TZ` 指定系統時區並斷言偏移與空窗已生效,`test/fixtures/dst-key.mjs` 於假時鐘下以 formatter 建檔;春季空窗、秋季重複小時、timeZone 與系統時區相同、未給、系統無夏令而 timeZone 有夏令、含半小時夏令之格網〔系統 6 種 × timeZone 7 種 × day/hr × 隨機、轉換點前後與系統空窗之牆鐘,標準答案取 Intl `toLocaleString('sv-SE')`〕、無效 timeZone 拋錯、`isTimeZone` 接受者必建得出鍵)。驗證(2026-12-07 sl916):以鏡像根(改前之 `src`,經 `quiet-run --cwd` 於鏡像根執行)跑同檔 10 案 4 紅 6 綠:紅者為春季空窗之 hr 案(台北 02:00~02:59:59.999 之檔名得 `T03`)、Pacific/Apia 整日被跳過案(系統跳過之 2011-12-30 於 day、hr 之檔名皆被推成 2011-12-31)、格網案(依序首個系統時區 America/New_York 即 646 案中 9 案與 timeZone 之牆鐘不符而中止)、無效 timeZone 直呼 formatter 之訊息案(改前拋 `Invalid time zone specified: …`);綠者為 day 模式之空窗案、秋季重複小時、與系統時區相同、未給、系統無夏令、`isTimeZone` 接受者案(改前改後相同,屬回歸防線)。新舊對拍(2026-12-07 sl916,假時鐘下兩批寫入相隔 90 分鐘、雜湊整個輸出樹〔檔名＋每檔內容 sha256〕):系統時區 4 種(America/New_York、Asia/Taipei、Australia/Lord_Howe、Pacific/Apia)× `timeZone` 5 種(未給、Asia/Taipei、UTC、America/New_York、Australia/Lord_Howe)× day/hr × 隨機與各轉換點前後之時刻,900 案:882 案新舊輸出樹全同、18 案不同,18 案皆為改前與標準答案不符(新碼 0 案不符);工具以「多寫一檔」「少寫一檔」「改一個數字」三種變異驗過,各判該案不同。主控 mutcheck(21 項變異,涵蓋本輪改動行):首跑 17 殺 4 存,補 `unit-stats` 一案(K14 特徵測試)後重跑 19 殺,餘 2 項為 `isTimeZone` 之探測時刻 `0`→`1`／`-1`(等價:時區有效與否與探測時刻無關)。

### R13 transport target 一律傳 file URL

- 理由:pino 對非 `file://` 之 target 以 `'file://'+字串` 相接未編碼(`pino/lib/transport-stream.js:16`),路徑含 `%zz` 即 `URIError`。
- 規則:`target: pathToFileURL(fpFormatter).href`。
- 盤點:`git grep -n "target:" -- src/WSyslog.mjs`
- 測試:`test/unit-pathchars.test.mjs`(`#`、`%41`、`%zz`、空白)。

### R14 資料夾存在性判定一律跟隨連結

- 規則:主緒之 fdLog 驗證與 cleanLogs 皆經 `isFolder`,其為 wsemi `fsIsFolder(fd, { followLink: true })`(2026-12-15 起;原自寫 `fs.statSync(fd).isDirectory()`,行為相同)。不得省略 `followLink`:預設只認實體資料夾,junction/symlink 回 false,會使 cleanLogs 永遠略過。
- 盤點:`git grep --untracked -nE "fsIsFolder\(|statSync" -- src`(判準:只有 `isFolder` 內之 `fsIsFolder(fd, { followLink: true })` 1 筆)
- 刻意不套:cleanLogs 之刪檔維持 `fs.unlinkSync`,不用 wsemi `fsDeleteFileSafe`——其遇占用時之重試為同步等待(預設合計約 300 毫秒／檔),會阻塞宿主主緒;被占用者留待下次清理即可。
- 測試:`test/unit-fdLog.test.mjs`「fdLog 為連結:可寫且 numKeep 生效」。

### R15 formatter 之 `final` 不可對已 destroyed/errored 之內層串流呼叫 `end`

- 理由:會得 `ERR_STREAM_DESTROYED`,經 thread-stream 升級為主緒錯誤(run01 複審第 21 項)。
- 盤點:`git grep -n "final(callback)" -A 8 -- src/formatter.mjs`
- 測試:`test/unit-fdLog.test.mjs`「資料夾被換成檔案後結束無 ERR_STREAM_DESTROYED」。

### R16 `w-syslog/src/formatter.mjs` 必須可由套件名深層解析

- 規則:R4 之 (b)(c) 依賴之;日後若於 `package.json` 加 `exports`,須含 `./src/*`(否則依 Node exports 規則 `ERR_PACKAGE_PATH_NOT_EXPORTED`,全部落到 (d))。
- 盤點:`node -e "console.log(require('./package.json').exports)"`(判準:undefined,或含 `./src/*`)
- 測試:`test/unit-bundle.test.mjs` 之下游打包案(以模組解析取得 formatter)。

### R17 fdLog 於 `WSyslog()` 內解析為絕對路徑一次,主緒與 formatter 共用(D-11 (a))

- 理由:原主緒 cleanLogs 每次依當下 cwd 解析相對 fdLog,呼叫端 `process.chdir` 後會清到新 cwd 下同名資料夾(刪到他人之 log;run01 複審 `p-chdir.mjs` 實測)。
- 規則:`fdLogAbs = path.resolve(fdLog)` 供 fsCreateFolder、資料夾判定、cleanLogs 之讀刪與 formatter options;`delete` 事件之 `fp` 維持 `path.join(原fdLog, fn)`(相容既有斷言 `test/unit-cleanLogs.test.mjs`)。
- 測試:`test/unit-fdLog.test.mjs`「建立後 chdir:cleanLogs 只清原資料夾、事件 fp 維持原格式」。

### R18 fdLog 預設值與 interval 驗證於主緒與 formatter 兩處手寫,改其一須同步改另一(D9,設計限制)

- 理由:主緒驗證後才傳入 formatter,formatter 之預設為防禦性重複(run01 D9 判為設計限制,不收斂)。formatter 之 options 為內部介面(由 `WSyslog` 以已檢之值組成、經 structured clone 傳入;R6 跨版契約),本輪(R24)不改其讀法。
- 2026-12-02 sl795:主緒之預設改由 `getOptReader` 之呼叫承載(`rd.strict('fdLog', './_logs', …)`、`rd('interval', 'day', …)`),預設值不變,與 formatter 之值相同。
- 盤點:`git grep -nE "rd\.strict\('fdLog', './_logs'|rd\('interval', 'day'|fdLog = './_logs'|interval = 'day'" -- src`(判準:`src/WSyslog.mjs` 2 筆〔兩個 `rd` 呼叫〕、`src/formatter.mjs` 2 筆〔`fdLog = './_logs'`、`interval = 'day'`〕,值相同)
- 測試:無專屬測試(既有 `unit-basic`、`unit-cleanLogs` 之 day/hr 案間接涵蓋)。

### R19 對外事件一名一義:每個事件名只有一種觸發來源與一種 payload(run03 裁示)

- 理由:同一事件名承載兩種語意、只能靠 payload 型別區分,屬同名異義之契約陷阱(監聽 `log.error()` 之使用端會突然收到 Error,反之亦然);主控複審 run02 後裁示改用專用事件名。
- 規則:事件全集如下,不得增加第二種來源或第二種 payload;新增對外事件不得與既有事件名(含六個等級名)同名。
  - 等級事件 `fatal`、`error`、`warn`、`info`、`debug`、`trace`:只由對應等級方法觸發(`wrap`),payload `{ args }`。
  - `'delete'`:只由 cleanLogs 刪檔觸發,payload `{ fp, fn }`(`fp` 為 `path.join(原fdLog, fn)`,R17);首次清理之事件亦須可被建立後立即掛上之監聽器收到(R20)。
  - `writeError`:只由寫檔失敗(formatter 回報)與 transport 錯誤觸發,payload `Error`(R8 規則三)。
- 盤點:`git grep -nE "ev\.emit\(" -- src`(判準:恰 3 站點——`wrap` 之 `ev.emit(level, { args })`、cleanLogs 之 `ev.emit('delete', …)`、`emitWriteError` 之 `ev.emit('writeError', err)`);`git grep -nE "emit\('error'" -- src`(判準:0 筆)。
- 文件站點:`src/WSyslog.mjs` 之 JSDoc `@returns`、`README.md`〈Errors〉,須與上列全集一致。
- 測試:`test/unit-fdLog.test.mjs`「寫檔失敗轉發為 writeError」「寫檔失敗不觸發 'error'、各等級方法只觸發同名事件」。

### R20 自動清理之時序:首次清理延後到 `WSyslog()` 回傳後;`clear()` 被呼叫即停止自動清理(run04 裁示)

- 理由:原首次清理於 `WSyslog()` 內同步執行,其 `'delete'` 事件發出時尚無監聽者——承諾發事件、首批卻不可觀察之契約缺口(run03 §0.6 第 2 點;HEAD 即如此)。
- 規則一:首次清理以 **`setImmediate`** 排到下一個事件迴圈輪次。理由:它晚於本輪同步碼與其後全部 microtask(含 `await` 已完成之 Promise),建立後同步或經此類 await 掛上之監聽器皆來得及;`process.nextTick`/`queueMicrotask` 會先於 await 之後續執行而錯過;`setTimeout(0)` 有最小延遲且與 I/O、setImmediate 之先後不定。該 Immediate **不 unref**:建立後即結束之短命腳本仍會清理一次;Immediate 只撐到下一輪,不使行程懸置。
- 規則二:`clear()` 第一次被呼叫時(同步)即停止全部自動清理——取消尚未執行之首次清理(`clearImmediate`)並停止每小時清理(`clearInterval`);之後不再自動刪檔或發 `'delete'` 事件,亦不留懸置之計時器。兩者收斂在單一 `stopAutoClean`,不另寫第二處。手動 `cleanLogs()` 不受限(使用者顯式呼叫;`test/unit-fdLog.test.mjs` chdir 案依賴)。
- 規則三:首次、每小時、手動清理為同一個 `cleanLogs`,其本體全包 try/catch(讀夾失敗記 stderr `WSyslog cleanLogs error:`;單檔刪除失敗或 `'delete'` 監聽器拋錯皆略過並續刪下一檔),延後執行不改變錯誤處置,也不會在 Immediate 內拋出未捕捉例外。
- 盤點:`git grep -nE "setImmediate\(|clearImmediate\(|setInterval\(|clearInterval\(|stopAutoClean|^\s*cleanLogs\(\)" -- src/WSyslog.mjs`(判準:首次清理只經一處 `setImmediate` 排程、src 內無同步之 `cleanLogs()` 首次呼叫;`clearImmediate`、`clearInterval` 只在 `stopAutoClean` 內;`stopAutoClean` 只在 clear 開頭呼叫一次;其餘 `setImmediate(detach)` 屬 R8 規則四)。
- 已知限制:建立後經 I/O 等待才掛上之監聽器可能收不到首批事件(K10);建立後同一輪次內即 `clear()` 或 `process.exit()` 者不執行首次清理(前者為規則二、後者行程已結束)。
- 測試:`test/unit-cleanLogs.test.mjs`「首次清理於下一輪次執行」「首批事件:同步掛上」「首批事件:await 後掛上」「建立後立即 clear」。

### R21 「clear 後呼叫 log 方法」之文件須區分兩個時段(run04 裁示)

- 規則:JSDoc(`src/WSyslog.mjs` 之 `@returns`)與 README〈Usage〉須寫明:clear 進行中(尚未 resolve)呼叫者不寫出並觸發 `writeError`;clear 完成後呼叫者宿主拋錯。行為不變(R8 規則四)。
- 依據:run03 實跑(`tmp/probe/run03-events.mjs` 之 during-clear、after-clear)。
- 例外(讀碼推論,未實測):transport 已自行關閉(worker 以 0 結束且未發 `'error'`)時 clear 立即完成(`src/WSyslog.mjs` clear 之 closed/destroyed 分支),不存在「進行中」時段。
- 盤點:`git grep -n "writeError" -- README.md src/WSyslog.mjs`(判準:README〈Usage〉與 JSDoc 各有一句區分兩時段)。
- 測試:無專屬測試(文件規則);行為由 `test/unit-clear.test.mjs`「clear後再寫log」與 run03 探測涵蓋。

### R22 範例與測試以 wsemi 列舉 log 資料夾時須明示層數(wsemi 1.9.80 起)

- 規則:wsemi 1.9.80 起 `fsTreeFolder` 等列舉函數之第 2 參數為 opt 物件,**未給 `opt.levelLimit` 即窮舉全部層級**(舊版省略為只列第 1 層),給數字拋 `invalid opt: must be an object`。本庫 log 檔由 formatter 以 `path.join(fdLog, '<timeKey>.log')` 直接置於 fdLog 下、無子資料夾,範例與測試取 log 檔時一律寫 `{ levelLimit: 1 }`(保持只列第 1 層之語意),不給第 2 參數、不給數字。
- 本庫 `src/` 之執行碼不呼叫 wsemi 之列舉函數(0 處),只有 JSDoc 範例、README、根目錄範例與測試。
- 盤點:`git grep -nE "\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(" -- . ':!dist' ':!docs'`(判準:每處第 2 參數皆為 `{ levelLimit: 1 }`)。
- 站點全集(2026-11-26,`src/WSyslog.mjs` 行號 2026-12-07 sl916b 重核):`src/WSyslog.mjs:249`(JSDoc 範例)、`README.md:38`、`g.mjs:20`、`test/unit-basic.test.mjs:24`、`test/unit-clear.test.mjs:80`,皆已套。
- 測試:`test/unit-basic.test.mjs`、`test/unit-clear.test.mjs`(列舉後以第 1 項為 log 檔讀回內容並逐行比對)。

### R23 本輪統計(`getStats()`、`resetStats()`)只存於記憶體,不改變寫出與事件,輸出通道遮憑證,記憶體有界(2026-11-30 sw740,使用端提議 Gitea #244)

- 理由:批次程式於輪次結束時須知「這一輪有無 error 級紀錄、摘要為何」以寫入狀態檔與告警;使用端原各自包裝記錄器累計(轉呼叫並累計則數與最後數則),只攔得到經包裝之路徑(原始記錄器被傳給下層時漏計,使「本輪有無錯誤」偏向成功),各寫各的口徑。統計屬記錄器自身之通用能力(同層已有等級事件與 `writeError`),由記錄器統一提供;「是否計為本輪失敗」之政策(如可重試之逐項失敗)由使用端以 `opt.statsIgnoreEvents` 宣告(僅為名稱清單,不含邏輯);摘要字面(如 `${event}: ${msg}`)與事件物件之追蹤留在使用端,不進本庫;不放 wsemi(單一套件使用之錯誤摘要字樣,依 wsemi 收錄原則不收)。
- 規則一(位置與順序):統計只由 `wrap` 於 `ev.emit` 與寫入 pino **之前**記錄(`recordStats`),其內部拋錯被隔離;`errorCount` 於遮罩、截斷與依 event 計數之前即計入(其後之任何失敗皆不使本輪錯誤漏計);不改變引數、寫出內容與事件(R19 事件全集不變:`ev.emit(` 仍恰 3 站點)。
- 規則二(口徑):`count` 計各等級方法之呼叫次數(含 pino 預設濾除之 debug、trace,含 dead 之後不寫出者——因統計先於 dead 判斷);`errorCount` 為 fatal 與 error 之次數,不含 `opt.statsIgnoreEvents` 所列 event(以原 event 全字串比對,非遮罩截斷後之字串);`errorByEvent` 含所列者;`recent` 只含 fatal/error 且不含所列者,至多 `opt.statsKeep` 則(預設 3、上限 1000,0 為不保留內容),由舊至新,每則 `{ level, event, msg, time }`。
- 規則三(msg 與 event 之取法):對應 pino 實際寫出之 msg(實跑探測,測試以 32 種呼叫形式與 log 檔逐案比對):第 2 引數非 undefined 者即 msg(含 `''`;非文字者為 `''`),否則物件取 `obj.msg`(非 undefined 者,含 `''`、`null`),無則取 `obj.err.message`;Error 為第 1 引數時取第 2 引數,無則取其 message;`null`/`undefined` 為第 1 引數時取第 2 引數;字串、數字、布林、bigint 為第 1 引數時取其文字;一律轉為字串(數字、布林、bigint 轉字串,物件為 `''`);**值為 `Error` 者**(第 2 引數、`obj.msg`,含 `(null, err)`、`(undefined, err)`、`(err, err)` 之第 2 個)log 檔寫出與統計皆為其 `message` 字串,`message` 非字串或讀取拋錯為 `''`(寫出經 pino `serializers.msg`〔`serializeMsg`〕,統計經 `toText`,兩者共用 `errMsgText`;2026-12-07 sl916b,K14;跨 realm 之 Error〔`vm` 環境〕非 `instanceof Error`,不在此列,維持寫出 `{}`、統計 `''`);不還原 pino 之 printf 式插值(K11)。event 取 `obj.event`(須為字串,否則 `''`)。讀取拋錯(存取器、已撤銷之 Proxy)之欄位視為空字串,不使記錄拋錯、不使計數漏計。
- 規則四(輸出通道之遮罩與有界,依 dspec〈診斷輸出與遮罩〉D3、D4):`getStats()` 為新增之對外輸出通道,`msg` 與 `event` 皆先經 wsemi `maskDiagText(s, [])` 遮憑證(只遮憑證:網址帳密、`password=`、`token:`、Bearer 等,不遮路徑)再截斷(msg 至多 200 字元、event 至多 100 字元,超出接 `...`,截斷點落在代理對中間時多捨一個碼元);先遮後截以免截斷點留下殘缺之憑證;`errorByEvent` 之鍵為遮罩截斷後之 event,不同 event 至多 100 個(超出併入 `'(other)'`,K13);`recent` 至多 `statsKeep` 則。log 檔本身之內容不遮罩(既有行為不變)。`maskDiagText` 自身有長度上限(2 萬字元)且永不拋錯。
- 規則五(快照):`getStats()` 每次回傳新物件(`count`、`errorByEvent`、`recent` 皆為副本,可 JSON 往返,`errorByEvent` 以 `Object.fromEntries` 產生使 `__proto__` 等亦為自有鍵);`resetStats()` 歸零並重設 `startTime`(不動 `statsKeep`、`statsIgnoreEvents`);兩者於 `clear()` 之後仍可呼叫。
- 規則六(opt,依 dspec〈輸入參數之檢測機制〉K3、K4、K9、V4、V9、V11):`opt.statsKeep`(有效整數 0~1000,數字字串轉換後使用;以 `rd.int` 讀取——`iseint` 判定、`cint` 轉數值,2026-12-01 sl789 起,取代自寫之 `Number(rd(…, iseint…))`)與 `opt.statsIgnoreEvents`(至多 100 項、每項非空字串之陣列)經 wsemi `getOptReader` 讀取:opt 須為一般物件(原型為 `Object.prototype` 或 `null`)、只讀自有屬性、每鍵只取一次(wsemi 1.9.91 起;非一般物件之 opt 與繼承之鍵視為未給,`opt.debug` 亦讀不到),給了而非預期者與讀取拋錯者視為未給、改用預設,`opt.debug === true` 時警告(不含傳入之值與拋出之內容,出口 `opt.funLog` 或 `console.warn`;讀取拋錯者之 `reason` 為 `'unreadable'`,wsemi 1.9.91 起);`statsIgnoreEvents` 任一元素不合(含稀疏陣列之空洞、存取器元素〔2026-12-15 起不論拋錯與否皆不呼叫而視為不合〕)即整個視為未給(寧多計失敗,不漏計),且以檢測當下取得之副本使用(`snapIgnoreEvents`,以 wsemi `chkValues` 種類 `S1` 檢測並取副本,不隨呼叫端之陣列後續變動);不改寫呼叫端之 opt。(2026-12-02 sl795 更新:原載「既有之 `fdLog`、`interval`、`numKeep`、`timeZone` 之讀法不動」已由 R24 取代,該四鍵亦經同一個 `getOptReader` 讀取;`opt.debug`、`opt.funLog` 現亦用於 `interval` 之警告。)
- 規則七:不得新增 `src/` 檔(`unit-bundle` 斷言 dist 恰三支 umd);統計邏輯留在 `src/WSyslog.mjs`。
- 盤點:`git grep -nE "ev\.emit\(" -- src`(判準:3 站點,不變);`git grep -nE "recordStats" -- src`(判準:定義 1 處、`wrap` 內呼叫 1 處且先於 `ev.emit(level`);`git grep -nE "rd\.int\('statsKeep'|Number\(rd|maskDiagText" -- src`(判準:`rd.int('statsKeep'` 1 處、`Number(rd` 0 處〔2026-12-01 起〕;`maskDiagText` 只用於統計之遮罩);2026-12-02 sl795 起 `iseint` 曾另用於 `numKeep`(R24),2026-12-07 sl916 起 `numKeep` 改 `rd.strictInt`,`src/WSyslog.mjs` 之 `iseint`、`cint` 皆回到 0 處(整數之讀取一律經 `rd.int`、`rd.strictInt`)。`git grep -nE "errMsgText|serializeMsg|serializers" -- src`(判準,不計 `//` 註解行:`errMsgText` 定義 1 處、呼叫 2 處〔`toText` 之 Error 分支、`serializeMsg`〕;`serializeMsg` 定義 1 處、傳入 pino 之 `serializers: { msg: serializeMsg }` 1 處;2026-12-07 sl916b,K14)。
- 測試:`test/unit-stats.test.mjs`(29 案〔2026-12-07 sl916 mutcheck 補「值為Error物件之第2引數或msg」特徵測試 1 案,sl916b 改為斷言寫出與統計一致,見 K14〕;2026-12-01 sl789 新增 V4〔非一般物件與繼承之鍵不讀、原型為 null 者照讀〕、V11／K9〔讀取拋錯於 debug 時警告 `reason: 'unreadable'`、每鍵只取一次〕2 案,有效值清單補 `'+2'`、`'-0'`);變異 53 項(2026-11-30,鏡像根逐項改壞 `src/WSyslog.mjs` 後只跑該檔):51 項轉紅,2 項存活皆為等價或防禦性(M22 `Number()` 轉換:JS 比較運算對數字字串與 `Number()` 同為 ToNumber;M37 `pickEventMsg` 外層 catch:內部各步已逐一隔離,無輸入可達)。2026-12-01 sl789 對 `rd.int` 之一行另植 5 項:下限 0→1、拿掉上限、預設 3→5、範圍為空 4 項轉紅;「改回不轉換之 `rd`(回原字串)」存活,同 M22 為等價(`statsKeep` 只用於 `statsKeep <= 0`、`recent.length > statsKeep` 兩個與數字之關係比較;隨機對拍 20 萬個 `iseint` 有效之數字字串〔空白、正負號、`.0`、科學記號、前導 0、`-0`〕,與 `Number()` 結果之差異 0)。新增 2 案以鏡像根(HEAD 之 `src` + wsemi 1.9.90)跑皆轉紅。2026-12-02 sl795:V4 案改為斷言「opt 之原型為他物件者(自有或繼承之統計鍵)因嚴格鍵而同步拋 `invalid opt: must be a readable object`(R24)」,Object.prototype 上之繼承之鍵(統計鍵、debug、funLog)不讀之斷言移至 `test/unit-opt.test.mjs`(於子程序暫置、呼叫後即移除)。2026-12-07 sl916b(K14,Error 值之 msg):K14 案改為斷言 log 檔寫出之 `msg` 為 `message` 字串且同統計(11 個呼叫形式:第 2 引數、`msg` 值、`(null, err)`、`(undefined, err)`、`(err, err)`、Error 子類別、`message` 非字串、`message` 存取器拋錯、空 message),`forms` 另加 2 種(共 32 種,各與 log 檔逐案比對);修前碼(sl916b 起點快照)2 案紅(寫出之 `msg` 為物件 `{}`)、修後 29/29 綠;L3 對拍(起點快照對現行,60 個呼叫形式各建 logger 寫一則,輸出樹之檔名與全文於正規化 `time`、`pid`、`hostname` 後雜湊):45 個非 Error 形式逐位相同、15 個 Error 形式恰為「第 1 個 `"msg":{}` 改為 `"msg":<message>`」且與改前不同,改前跑兩次校準差異 0,工具以「多寫一檔」「少寫一檔」「level 數字改 1」三種變異驗過(皆只判第 3 項不同);mutcheck(主控工具,`--test-timeout 60000 --bail`)對現行 `src` 相對 HEAD 之全部改動行 27 項:25 殺 2 存(2 存為 `isTimeZone` 之 `0`→`1`／`-1`,等價,同 sl916,證據重跑),其中 sl916b 改動行 8 項全殺;:390 之 pino 選項為物件屬性,無適用之運算子,以修前紅(拿掉該選項即改前碼)代之;全套 4 輪:3 輪 114/114,1 輪 113/114(`unit-lifecycle` R9 計時逾 10 秒上限之負載偶發,單跑 3/3,上限不放寬;2026-12-08 sl1015 起 R9 之判準已改為「完成路徑非逾時分支」,不再有牆鐘 10 秒門檻,故此偶發不再轉紅,見 R9)。

### R24 `WSyslog` 與 `clear` 之 opt 鍵一律經 wsemi `getOptReader` 讀取;`fdLog`、`timeZone`、`numKeep` 為嚴格鍵,給了而無效即同步拋錯(2026-12-02 sl795,第 795 項;承 sl789 需裁示)

- 理由:原 `fdLog`、`interval`、`numKeep`、`timeZone` 以 lodash `get` 讀、`clear` 之 `timeLimit` 以 `get`＋`ispint` 讀,會讀繼承之鍵與非一般物件(類別實例等)之 opt(與 dspec〈輸入參數之檢測機制〉V4 丙不一致),且給了而無效一律靜默改用預設:`fdLog` 為寫入與刪除目標(`cleanLogs` 刪該夾內合日期樣式之舊檔),誤值被改走 `./_logs` 使用端不自知;`timeZone` 為非字串時被改用系統時區,切檔邊界與檔名之日期標籤即錯位;`numKeep` 之 `Infinity`(原意為不刪)被 `ispint` 收下、`0`、負數、小數卻改用 365,決定刪檔時機之鍵處置不一致。`clear` 之 `timeLimit` 超過 2147483647(含 `Infinity`、`'0x10'` 之 `ispint` 通過者)傳入 `setTimeout` 後 Node 改為 1 毫秒,逾時分支立即終結 worker。
- 規則一(逐鍵之處置):

| 鍵 | 用途 | 處置 | 理由 |
|---|---|---|---|
| `fdLog` | log 檔寫入之夾,亦為 `cleanLogs` 刪舊檔之夾 | **嚴格**:`rd.strict`(檢測函數 `isstr`)加 wsemi `chkPath`;給了而非原始字串(含包裝物件)、空字串、含 NUL、讀取拋錯 → 同步拋 `invalid opt.fdLog: must be a non-empty string` 或 `invalid opt.fdLog: must not contain a NUL character`(V19,不回顯);未給(undefined、null)取 `'./_logs'` | dspec 第 660 行〈寫入或刪除目標之路徑 opt 比照〉;同 wsemi `fsSrlog` 之 `opt.fdLog`(R-OPT-WRITE-TARGET-01) |
| `timeZone` | 切檔邊界與檔名之時區 | **嚴格**:`rd.strict` 加 `isTimeZone`(`date2strTZ(0, v) !== ''`,即非空原始字串且 `Intl.DateTimeFormat('en-US', { timeZone })` 接受;2026-12-07 sl916 起,原自寫 `typeof`＋`Intl.DateTimeFormat` 之 try;499 個輸入〔Intl 之 418 個時區名稱與別名、偏移寫法、前後空白、非字串〕新舊判定差異 0);無效 → `invalid opt.timeZone: must be an IANA time zone name on this runtime, e.g. 'Asia/Taipei'`;未給為 `null`(系統時區) | K3 例外「決定資料口徑」:改用系統時區使紀錄落入另一時區之日期或小時檔(檔名之日期標籤錯位);原對無效名稱已同步拋(R12),本輪擴及非字串與空字串,訊息改 V19(原訊息含輸入值,違 V20) |
| `numKeep` | 保留檔數,決定自動刪檔之時機 | **嚴格**:`rd.strictInt('numKeep', null, { min: 1 }, …)`(wsemi `iseint` 判定,通過者由 `rd.strictInt` 轉數值,K4;2026-12-07 sl916 起,原 `rd.strict` 加自行 `iseint`、`cint`;40,072 個輸入〔特殊值 72 個與隨機之數字、數字字串各 20,000 個,含前導零、空白、正負號、小數點、科學記號、`'0x10'`、`-0`、超出安全整數、包裝物件、存取器拋錯、已撤銷之 Proxy〕新舊之回傳值〔含型別〕或拋錯訊息差異 0,工具以三種變異驗過);無效 → `invalid opt.numKeep: must be a positive integer`;未給依 `interval` 取 365(day)或 365*24(hr) | K3 例外「決定刪除時機」(同批 w-dwdata-tweqmp `timeToleranceRemove` 之處置);改用預設會使原要全留(`Infinity`)或誤值被改為只留 365 個 |
| `interval` | 分檔粒度 | 一般:`rd`,非 `'day'`、`'hr'` 或讀取拋錯 → `'day'`,`opt.debug === true` 時警告 `invalid opt.interval: must be one of 'day', 'hr', using default 'day'` | K3:改用 `'day'` 只使分檔變粗,紀錄仍落入其時間所屬之檔,不改變刪除之對象,不屬錯置;主控 2026-12-02 裁定維持一般鍵(分檔粒度只影響檔案切分,不改變紀錄內容,非資料口徑) |
| `clear` 之 `timeLimit` | 逾時保險毫秒 | 一般:另以 `getOptReader('w-syslog clear', optClear).int`,有效整數 1~2147483647(數字字串轉換後使用);非預期(含 0、負數、小數、超過上限、`Infinity`、`'0x10'`)、非一般物件之 optClear、讀取拋錯 → 預設 60000,`optClear.debug === true` 時警告 | K3〈超出範圍亦同〉(計時毫秒超過 2147483647 視為未給);`clear` 無嚴格鍵,故其 opt 非一般物件時視為未給、不拋 |
| `statsKeep`、`statsIgnoreEvents`、`debug`、`funLog` | 本輪統計與警告 | 不變(R23);僅共用同一個 `rd` | sl789 已處理 |
| `fdLog` 不可建立之訊息 | `WSyslog()` 建夾失敗時之拋錯 | 固定詞彙加系統錯誤碼,不帶路徑(`msgCreateFail`;2026-12-02 sl795b,主控裁定乙);2026-12-07 sl916 起錯誤碼取自 wsemi `getDiagBriefErr(error).errCode`(SYS 系統錯誤名與 NODE 集合之白名單),存在判定取自 `fsExists`,見規則五 | dspec V20 不回顯輸入值;路徑屬敏感類 |
| formatter 之 options(`interval`、`fdLog`、`timeZone`) | 傳給 transport worker | 不改 | 內部介面:由 `WSyslog` 以已檢之值組成、經 structured clone 傳入(R6 跨版契約、R18 防禦性預設) |
| 刻意不做:`fdLog` 之路徑形態(磁碟根、`.`、UNC 等)拒收 | — | 不拒 | `cleanLogs` 只刪該夾內合 `^\d{4}-\d{2}-\d{2}(T\d{2})?\.log$` 之檔、不遞迴;dspec 第 660 行所列為「非字串、空字串、含 NUL 等」;拒收有效字串輸入即改變有效輸入之行為 |

- 規則二(順序,先於任何寫入):`getOptReader` 之後依 `fdLog`、`timeZone`、`numKeep`(嚴格鍵)讀取並檢查,其後才讀 `interval`、`statsKeep`、`statsIgnoreEvents`(一般鍵),故嚴格鍵之拒收先於警告;以上全部先於 pino 瀏覽器版檢查、`fsCreateFolder`、`pino.transport`(worker)與清理計時器。嚴格鍵讀取拋錯 → 該鍵之訊息(不含拋出之內容),每鍵只取一次。
- 規則三(V4 丙):讀嚴格鍵,故 opt 給了而非一般物件(陣列、函數、字串、數字、布林、類別實例、`Map`、`Date`、原型為他物件者)或不可讀(已撤銷之 Proxy、`getPrototypeOf` 陷阱拋錯)即拋 `invalid opt: must be a readable object`(原視為未給);繼承之鍵(`Object.prototype` 上)一律不讀。
- 規則四:V19 訊息固定且不帶輸入值(V20);`WSyslog` 之拒收以同步拋錯為失敗通道(與 R12 同)。
- 規則五(2026-12-02 sl795b,主控裁定乙):`fdLog` 不可建立之訊息(R8 規則一;操作失敗,V19 範圍外,但 V20 不回顯輸入值、路徑屬敏感類)改為 `w-syslog: can not create fdLog (code <系統錯誤碼>)`,不帶路徑(`msgCreateFail`);原訊息回顯路徑之測試無,另補 `test/unit-fdLog.test.mjs` 2 案。已存在之連結(junction/symlink)仍依 R14 以 `isFolder` 判定、視為可用,不經此訊息。2026-12-07 sl916(SL3、SL4):`(code X)` 之 X 改取 `getDiagBriefErr(rCreate.error).errCode`——wsemi 只收白名單內之錯誤代碼(SYS:libuv 系統錯誤名如 `ENOENT`、`ENOTDIR`、`EACCES`、`EPERM`、`EEXIST`、`EROFS`、`ENOSPC`;NODE:Node 內部與 TLS 代碼),不再以 `^[A-Z][A-Z0-9_]{0,63}$` 樣式放行任意大寫識別字;Node 與 libuv 之 160 個錯誤名稱(`util.getSystemErrorMap()`、`os.constants.errno` 與補列)中,改前附者 160、改後附者 68,白名單外之 92 個(`WSA*`、`EAI_ADDRFAMILY` 等、`UNKNOWN`、`EOF`、`ENXIO`、`EOPNOTSUPP`、`EILSEQ`、`ENOTTY` 等)不再附,改為 `(exists and is not a folder)`(路徑已存在,`fsExists` 判定)或無尾綴;建夾常見之失敗(`ENOENT`、`ENOTDIR`、`EACCES`、`EPERM`、`EEXIST`、`EROFS`、`ENOSPC`、`ENAMETOOLONG`、`EINVAL`、`EBUSY`、`ELOOP`)皆在白名單內,不變。`fsExists` 與改前 `lstatSync` 之差:同為 lstat(連結本身即存在),僅 lstat 拋非 ENOENT／ENOTDIR 之錯誤而 `statSync` 可取得時另判為存在、Windows 具名管道路徑(`\\.\pipe\…`)判為不存在(`fdLog` 為具名管道路徑非本套件之用法,未實測;其訊息若無白名單內之錯誤碼,則由 `(exists and is not a folder)` 變為無尾綴)。
- 盤點:`git grep -nE "get\(opt|get\(optClear|ispint|lodash-es/get" -- src/WSyslog.mjs`(判準:命中 `import get from 'lodash-es/get.js'` 1 筆,與 `msgCreateFail`、`onFormatterError` 內 `get(rCreate, …)`、`get(info, …)` 之呼叫〔其參數名為 `rCreate`、`info`,不以 `get(opt` 開頭〕;`get(opt`、`get(optClear`、`ispint` 0 筆;2026-12-07 sl916 起 `isestr` 用於 `snapIgnoreEvents`〔SL8〕,不再列為 0 筆);`git grep -nE "rd\.strict\(|rd\.strictInt\(|getOptReader\(" -- src/WSyslog.mjs`(判準:`rd.strict(` 2 處〔fdLog、timeZone〕,`rd.strictInt(` 1 處〔numKeep,2026-12-07 sl916 起〕,`getOptReader(` 2 處〔WSyslog、clear〕)。
- 測試:`test/unit-opt.test.mjs`(14 案:fdLog 非字串與空字串、含 NUL、opt 非一般物件、嚴格鍵之序、未給之預設、timeZone 無效、numKeep 無效與有效值之轉換、嚴格鍵讀取拋錯、嚴格鍵先於警告、interval 之警告、繼承之鍵不讀、clear 之 timeLimit 〔逾時分支〕與其警告)、`test/unit-lifecycle.test.mjs`(R12 案改為 V19 固定訊息)、`test/unit-stats.test.mjs`(V4 案)、`test/unit-fdLog.test.mjs`(fdLog 不可建立之固定訊息 2 案)。驗證(2026-12-02 sl795):鏡像根(HEAD 之 `src`)跑新案 14 紅 2 綠(2 綠為有效輸入不變之案:未給之預設、numKeep 之有效值轉換);變異 17 項,16 項轉紅,M7(`numKeep` 不經 `cint`)存活為等價——`numKeep` 只用於 `files.length - numKeep`,對 196,366 個 `iseint` 有效之數字字串、8 個檔數共 1,570,928 次比較,與 `cint` 結果之差異 0;L3 新舊對拍 58 案有效輸入(輸出樹、同步清理後剩餘檔、`'delete'` 事件)差異 0,工具以「多寫一檔」「多刪一檔」「改一個數字」三種變異驗過(各判 58、45、43 案不同),目前 `src` 連跑兩次差異 0。2026-12-07 sl916:`test/unit-fdLog.test.mjs` 之固定訊息案依 `getDiagBriefErr` 判定附碼與否(白名單內附、白名單外之碼依規則五不附,兩種平台皆可通過);另補 1 案於同步區間替換 `fs.mkdirSync`(`fsCreateFolder` 經 `fs` 物件之屬性呼叫)注入 10 種錯誤碼(`EACCES`、`ENOSPC`、`EROFS` 附碼;`UNKNOWN`、`EOF`、`ENXIO`、小寫、數字、空字串、無 code 不附),各案前提以 wsemi 白名單判定核對、訊息不得含路徑與原始訊息;該案於改前碼、舊式 `error.code` 加格式檢查、永不附碼、只擋 `UNKNOWN` 之變異皆轉紅。2026-12-02 sl795b(規則五):新增 2 案於修前碼 2/2 紅;`msgCreateFail` 變異 6 項(回顯路徑、拿掉 code 分支、拿掉 exists 分支、回退舊訊息、碼格式不驗、連結視為不可用〔R14〕)5 項轉紅,「碼格式不驗」存活為等價之防禦性分支(Node 之 134 個 `os.constants.errno` 名稱皆符合 `^[A-Z][A-Z0-9_]{0,63}$`);全套 101 案全綠;L3 對拍未重跑(改動只在失敗分支)。

### R25 行程結束中未能確認寫出完成或有未送達之寫檔失敗者,須就地同步告知(2026-12-09 sk1209,第 1029 項,K15、K16)

- 理由:`'exit'` 掛勾內事件迴圈不再執行——相依 thread-stream 放棄時之 `'error'`(`setImmediate` 發出)與 worker 之 `postMessage`、`console.error` 永不送達;pino 於該掛勾內同步呼叫 transport 之 `flushSync()` 與 `end()`。原結果:資料遺失而離開碼 0、stderr 空、無 `writeError`。
- 規則一(何謂結束中):模組層只掛一次 `process.prependListener('exit', …)` 記 `exiting`(先於 pino 之退出掛勾)。非結束中者下列各點皆不動作(`clear()` 路徑由 R8、R11 之出口通報)。唯一另讀未公開屬性 `process._exiting` 之處是建立當下之 `bornExiting`:首個實例即建立於 `'exit'` 掛勾內時上述監聽器不及執行,公開介面無從得知;該屬性不存在時退回只看 `exiting`。
- 規則二(取得放棄之訊號):只包**本實例**之 `transport.flushSync` 與 `transport.end`(相依之原函數照呼叫,回傳值與拋錯不變;不改相依原始碼與原型)。結束中而 `end()` 後 `writableErrored` 非空、或 `flushSync()` 拋錯,即為未能確認寫出完成;已由 `'error'` 通報者(`dead`)不另印。另:結束中而 transport 已 `writableEnded`,或實例建立於結束中(`bornExiting`),仍呼叫會寫出之等級方法者(`log.isLevelEnabled`),該筆不會寫出,同此處理。
- 規則三(訊息):固定詞彙 `MSG_EXIT_LOSS`,以 `fs.writeSync(2, …)` 同步寫出,每實例至多一行,不含日誌內容、路徑與相依之錯誤文字,不改離開碼;資料完整時不得出現。文字:`w-syslog: process is exiting before all logs were confirmed written, some logs may be lost; await log.clear() before the process ends`。
- 規則四(寫檔失敗之同步補發):formatter 除 `postMessage` 外,另把失敗次數與最近 8 次(`FAIL_KEEP`)之 `{ i, message, code, syscall, path }`(`i` 為第幾次;各字串至多 500 字元)寫入主緒給之 64KB `SharedArrayBuffer`(options `sabFail`;格式為跨版契約,R6 只增不改;**先寫內容後加次數,且先於 `postMessage`**)。結束中之 `end()`／`flushSync()` 後,主緒對 `i` 大於已收到回報數者**逐次**以與 R8 同一出口(`emitWriteError`)發 `writeError` 並同步寫一行 `w-syslog formatter error: <message>`;超出所留次數者另寫一行 `w-syslog: <n> earlier formatter errors not shown`;已收到者不重複。
- 規則五(同一次失敗之 stderr 只有一個出口):於 thread-stream 之 worker 內且已記入共享記憶體者,formatter 不自行寫 stderr,回報事件附 `text`(即 `console.error('w-syslog formatter error:', err)` 所印全文),由主緒收到時寫出;其餘(未給 `sabFail` 之舊版主緒、直接呼叫 formatter)由 formatter 自行 `console.error`;未帶 `text` 之回報(舊版 formatter)主緒不寫。理由:worker 之 `console.error` 經主緒轉送,與 `postMessage` 各自送達,兩端皆印時緊接結束者同一失敗印兩行(改前實測:就緒延遲情境 400 次中 147 次)。
- 規則六(補發之 `writeError` 排在各實例寫出之後):監聽器屬使用端之碼,可能呼叫 `process.exit()`;故先排入模組層佇列,由排在各 pino 退出掛勾之後的 `relayTail` 發出(`keepRelayLast()` 於建立後與 transport `'ready'` 後各一次,因 pino 於就緒時改掛退出掛勾);`relayTail` 已執行過者直接發。
- 規則七(宿主之監聽器上限門檻不變):模組於 `'exit'` 共掛 2 個監聽器,首次掛時 `process.setMaxListeners(getMaxListeners() + 2)`(上限 0 即不設限者不動)。未同額調高時,同步建立 9 個實例即出現 `MaxListenersExceededWarning`(改前 11 個)。增減模組層之 `'exit'` 監聽器時同步改此量。
- 刻意不做:①結束路徑之放棄不另發 `writeError`(需求只要 stderr;事件監聽器於結束中只能做同步工作);②不保證完整落盤(10 秒上限屬相依);③寫檔失敗走 R8 之出口,不另印 `MSG_EXIT_LOSS`(同一次失敗不重複通報)。
- 盤點:`git grep --untracked -nE "prependListener|MSG_EXIT_LOSS|noticeLoss\(\)|sabFail" -- src`(判準,不計註解:`prependListener` 1 處;`MSG_EXIT_LOSS` 定義與 `noticeLoss` 內使用各 1;`noticeLoss()` 呼叫 2 處〔`checkExit`、`wrap`〕;`sabFail` 兩檔名稱一致);`git grep -nE "process\._exiting|process\.on\('exit'|prependListener\('exit'|setMaxListeners" -- src`(判準,不計註解:`_exiting` 只在 `bornExiting` 1 處;`'exit'` 監聽器恰 2 處〔`markExit`、`keepRelayLast`〕;`setMaxListeners` 1 處,其增量等於前項處數)。跨檔常數 `FAIL_SAB_HEAD` 兩檔同值(8)。
- 測試:`test/unit-exit.test.mjs`(31 案:放棄之三條退出路徑與 `flushSync` 逾時各印恰一行;`clear()` 路徑不印;資料完整之結束 stderr 為空〔含就緒後仍寫得出之遲到紀錄〕;監聽器上限門檻〔含宿主上限 1 與 0〕;已由 `writeError` 通報者不另印;結束中之遲到紀錄與建立於 `'exit'` 內之實例;補發之監聽器 `process.exit()` 不波及他實例、亦不略過排在本實例後之退出掛勾;多次失敗逐次(序號連續)與逾 8 次;部分已送達者只補發未送達者;未保留詳情僅 1 次亦記次數;補發者已執行後讀到者就地發;寫檔失敗後緊接 `clear()`／自然退出之通報與不重複;stderr 單一出口;任一端舊版之回報;重開檔後再通報;開檔失敗而無寫入亦回報;直接呼叫 formatter 之去重、結束回呼前已回報與共享記憶體內容)。主緒端之結束補發以「測試代 formatter 依跨版契約寫入共享記憶體」確定性驅動(`sab-` 起首之情境),不依賴寫檔失敗之時序與平台。打包版另由 `test/unit-bundle.test.mjs` 之 K15、K16 二案驗。故障注入 `test/fixtures/preload-ts-worker.mjs`(只作用於 thread-stream 之 worker;`WSL_TEST_FAULT`:`slow-write`、`slow-start`、`block-on-message`);子程序腳本之退出訊息字面釘於 `test/tools/kit.mjs` 之 `msgExitLoss`。
- 平台:log 檔名被資料夾占用時 Windows 為開檔成功、寫入 EISDIR(次數確定,斷言恰一次);POSIX 開檔即失敗(建立時之開檔與其後之重開可能各失敗一次,斷言至少一次且與 stderr 一一對應)。POSIX 之路徑本輪未實跑(CI 為 ubuntu)。

## 三、站點狀態(2026-10-14 run02 實作後,以 §二之盤點指令實跑;行號於 2026-12-09 sk1209 改動後以 `git diff -U0` 之區段位移換算並以 Grep 抽核,此前各次重核見 §二各規則之修訂紀錄)

| 規則 | 站點 | 狀態 |
|---|---|---|
| R1 | `src/*.mjs` 頂層 | 已套:盤點 0 筆(修前 `src/WSyslog.mjs:15`、:16) |
| R2 | `src/*.mjs` | 已套:盤點 0 筆(修前即 0 筆) |
| R3 | `src/WSyslog.mjs:27`(`getFpFormatter` :25-30 函式內,唯一一處);`src/resolveFormatter.mjs` 不讀 `import.meta` | 已套 |
| R4 | `src/resolveFormatter.mjs`(a)~(d);`src/WSyslog.mjs:21-30`(快取)、:380(首次 `WSyslog()` 時呼叫) | 已套 |
| R5 | `toolg/gDistRollup.mjs` 之 external 與 globals(`'pino'`);`src/WSyslog.mjs:365-367`(瀏覽器版 pino 同步拋) | 已套 |
| R6 | `src/WSyslog.mjs` options(名稱與語意不變,`fdLog` 改傳絕對路徑仍為字串);事件名 `wsyslogFormatterError`(`src/WSyslog.mjs`、`src/formatter.mjs` 各一處);sk1209 只增:options 之 `sabFail`、事件參數之 `text`(任一端為舊版者忽略之,見 R25 規則五) | 已套 |
| R7 | `test/tools/kit.mjs` 之 `buildPkg`(副本 + spawn 執行 `toolg/gDistRollup.mjs`)、`test/unit-bundle.test.mjs` | 已套 |
| R8 | 規則一 `src/WSyslog.mjs:372-377`(訊息 `msgCreateFail` :119-129);規則二 `src/formatter.mjs:167-178`(切檔重建、內層 error 監聽)、:30-96(`recordFail`、`textErr`、`report`);規則三 `src/WSyslog.mjs:426-461`(監聽與轉發;`emitWriteError` :429-436 為唯一轉發點,事件名 `writeError`)、:735-737(dead 後不寫);規則四 `src/WSyslog.mjs:535-538`、:618-633(close 後隔一個 setImmediate 才移除);規則五 `src/formatter.mjs:126-135`(`reportOnce`)、:172、:199(寫入回呼)、:217(結束回呼) | 已套 |
| R9 | `src/WSyslog.mjs` clear(盤點 `.flush(` 0 筆) | 已套 |
| R10 | `src/WSyslog.mjs:420` | 已套 |
| R11 | `src/WSyslog.mjs:637`(terminate 時 R8 之監聽仍在) | 已套 |
| R12 | `src/WSyslog.mjs:101-103`(`isTimeZone`)、:336(timeZone 之 `rd.strict`)、:374-377(fdLog 可建立);`src/formatter.mjs:137-154`(`getTimeKey`:日期鍵取自 `datems2strTZ`／`datems2str`,時區無效即拋錯,規則二) | 已套 |
| R13 | `src/WSyslog.mjs:406` | 已套 |
| R14 | `src/WSyslog.mjs` `isFolder` 及其 2 處使用(fdLog 驗證、cleanLogs)(盤點 `fsIsFolder(` 1 筆) | 已套 |
| R15 | `src/formatter.mjs:209-225`(`final`;另 :166 切檔時不 end 已毀損之串流) | 已套 |
| R16 | `package.json` | 已套(無 `exports`) |
| R17 | `src/WSyslog.mjs:370`(`fdLogAbs`)、:374、:375、:410(formatter options)、:546-577(cleanLogs 讀刪以 fdLogAbs,事件 fp 以原 fdLog) | 已套 |
| R18 | `src/WSyslog.mjs:328`、:342(`rd.strict`、`rd` 之預設);`src/formatter.mjs:103-106`、:109-112 | 刻意不收斂(兩處值相同) |
| R19 | `src/WSyslog.mjs:431`(`writeError`)、:567(`'delete'`)、:730(等級事件,`wrap` 經 :744-749 套六等級);文件站點 `src/WSyslog.mjs:283`(JSDoc)、`README.md`〈Errors〉;盤點 `emit('error'` 0 筆 | 已套 |
| R20 | 首次清理 `src/WSyslog.mjs:583-586`(唯一一處 `setImmediate` 排程,其內 :585 為 src 唯一之 `cleanLogs()` 呼叫);每小時 :589-591;`stopAutoClean` :595-601(`clearImmediate` 與 `clearInterval` 只在此);clear 開頭 :611 呼叫一次;fin 內已無 `clearInterval`;文件站點 `src/WSyslog.mjs:283`、`README.md`〈Notes〉 | 已套 |
| R21 | `src/WSyslog.mjs:283`(JSDoc,clear 進行中/完成後)、:604-605(clear 之註解);`README.md`〈Usage〉 | 已套 |
| R22 | `src/WSyslog.mjs:305`(JSDoc 範例)、`README.md:55`、`g.mjs:20`、`test/unit-basic.test.mjs:24`、`test/unit-clear.test.mjs:80`(皆 `{ levelLimit: 1 }`) | 已套 |
| R24 | `src/WSyslog.mjs:101-103`(`isTimeZone`)、:39-40(`CLEAR_TIME_LIMIT_*`)、:119-129(`msgCreateFail`)、:325(`getOptReader`)、:328-332(fdLog)、:336(timeZone)、:339(numKeep 之 `rd.strictInt`)、:342(interval)、:344-348(numKeep 之預設)、:374-377(fdLog 不可建立之訊息)、:614-615(clear 之 `timeLimit`);文件站點 JSDoc :274-283、`README.md`〈Options〉、〈Breaking changes〉 | 已套(逐鍵表見 R24 規則一) |
| R23 | `src/WSyslog.mjs:132-267`(`STATS_*` 常數、`cutText`、`errMsgText` :157-165、`serializeMsg` :168-177、`toText`、`maskText`、`pickEventMsg`、`snapIgnoreEvents`);:541(`pino({ serializers: { msg: serializeMsg } }, transport)`,K14);:350-362(兩個 opt 鍵之讀取,共用 R24 之 `rd`);:667-716(`resetStats`、`recordStats`、`getStats`);:728(`wrap` 內先於 `ev.emit` 呼叫);:752-753(`ev.getStats`、`ev.resetStats`);文件站點 JSDoc :279-283、:297-301、`README.md`〈Run statistics〉 | 已套 |
| R25 | `src/WSyslog.mjs:43-97`(`FAIL_SAB_*`、`MSG_EXIT_LOSS`、`markExit`、`relayTail`、`keepRelayLast`、`writeStderrSync`)、:382-390(`markExit()`、`bornExiting`、`sabFail`)、:412(options)、:423-424(`keepRelayLast`)、:451-459(`onFormatterError`)、:465-532(`noticeLoss`、`relayFail`、`checkExit`、兩個方法之包裝)、:738-740(`wrap` 內遲到紀錄);`src/formatter.mjs:22-53`(共享記憶體格式、`recordFail`)、:56-67(`textErr`)、:73-96(`report`);文件站點 `src/WSyslog.mjs:283`(JSDoc)、`README.md`〈Errors〉之 Incomplete writes、〈Breaking changes〉 | 已套 |

## 三之一、測試對照(`npm test`:`mocha --parallel "test/*.test.mjs" --timeout 180000`)

| 測試檔 | 涵蓋規則 | 案數 |
|---|---|---|
| `test/unit-basic.test.mjs`(原 basic) | U1 寫出 | 1 |
| `test/unit-clear.test.mjs`(原 clear) | clear 語意、冪等、子程序退出、壓測、clear 後再寫殺宿主(R8 規則四) | 5 |
| `test/unit-cleanLogs.test.mjs`(原 cleanLogs) | numKeep、delete 事件之 fp 格式(R17 相容)、R20(首次清理於下一輪次、首批事件同步/await 後可收、建立後立即 clear 不清理且可退出) | 9 |
| `test/unit-timeZone.test.mjs`(原 timeZone) | timeZone 檔名(真實時間) | 2 |
| `test/unit-timeZoneDst.test.mjs` | R12 規則二(日期鍵與系統時區及其夏令時間無關:子程序以 `env.TZ` 指定系統時區、假時鐘、`test/fixtures/dst-key.mjs`;春季空窗 hr/day、秋季重複小時、與系統時區相同、未給、系統無夏令、Pacific/Apia 跳日、系統 6 種 × timeZone 7 種之格網、無效 timeZone 直呼 formatter 拋錯、`isTimeZone` 接受者必建得出鍵) | 10 |
| `test/unit-bundle.test.mjs` | R1、R2、R3(靜態);建置(R5、R7:副本執行 `toolg/gDistRollup.mjs` 之離開碼/警告、產出檔名、external);U2~U9;R4/R16(解析落點);R25、R8 規則五於打包版(退出訊息、結束中之寫檔失敗) | 18 |
| `test/unit-resolveFormatter.test.mjs` | R4 (a)~(d)、載入時不解析、上一層 `package.json` 無法判為本套件之 14 種變體不採用同層同名檔(`isPkgRoot` 之 `fsReadJson` 判定,2026-12-07 sl916)、BOM 開頭依去 BOM 後之內容判定之 2 案(2026-12-09 sk1209b) | 9 |
| `test/unit-fdLog.test.mjs` | R8(不可建立〔含固定訊息不回顯路徑 2 案,R24;注入錯誤碼驗 SL4 白名單兩向 1 案〕、被刪重建、換成檔案、`writeError` 事件、無人監聽)、R12、R14、R15、R17、R19(失敗不觸發 `'error'`、各等級方法只觸發同名事件) | 11 |
| `test/unit-lifecycle.test.mjs` | R9、R10、R11、R12(timeZone 無效之 V19 固定訊息,R24) | 7 |
| `test/unit-exit.test.mjs` | R25、R8 規則五、R6(K15 退出訊息:放棄時出現、資料完整時不出現、不重複通報、監聽器上限門檻;K16 寫檔失敗之通報、逐次、單一出口與去重、任一端舊版) | 31 |
| `test/unit-opt.test.mjs` | R24(fdLog 非字串/空字串/含 NUL、opt 非一般物件、嚴格鍵之序與先於警告、未給之預設、timeZone 無效、numKeep 無效與有效值之轉換、嚴格鍵讀取拋錯、interval 之警告、繼承之鍵不讀、clear 之 timeLimit 與其警告) | 14 |
| `test/unit-pathchars.test.mjs` | R13 | 4 |
| `test/unit-stats.test.mjs` | R23(計數、依 event、最近則與輪替、statsKeep 與 statsIgnoreEvents 之有效值/無效值/邊界/debug 警告/快照、opt 須為一般物件且只讀自有屬性(V4)、讀取拋錯之警告與每鍵只取一次(V11、K9)、32 種呼叫形式與 log 檔逐案比對、值為 Error 物件之引數〔K14:寫出與統計皆為 message 字串,2026-12-07 sl916 mutcheck 補特徵測試、sl916b 改為斷言一致〕、遮罩與截斷與邊界、有界、快照、resetStats、不改變寫出與事件、統計先於 emit、統計內部失敗隔離、clear 後、dist 載入) | 29 |

共用工具:`test/tools/kit.mjs`(不帶 `.test.`,不被 mocha 收集);故障注入 `test/fixtures/preload-ts-worker.mjs`(經子程序之 `NODE_OPTIONS=--import=` 載入);暫存一律 `test/_tmp/<案名>/`,各檔 `after` 清除。

## 四、已知限制(文件化,不修)

| # | 限制 | 依據 |
|---|---|---|
| K1 | pino 被一併打包(U9、U10)不支援 | pino 官方 `docs/bundling.md:3` |
| K2 | 其他打包器、pnpm/Yarn PnP 未驗證 | 合約外 |
| K3 | 同一 fdLog 被多個實例高量併寫會撕裂行(D22/D-13)→ fdLog 須每實例專用 | run01 實測 2 實例 × 20000 行每輪 2 行無法解析 |
| K4 | 資料夾被刪後、切檔前之寫入靜默遺失(Windows 可刪除含開啟中檔案之資料夾)(D18) | run01 複審 `p-folder-gone2.mjs rm` |
| K5 | SIGINT/SIGTERM 之預設處理不發 'exit',pino 補寫不執行(D21)→ README:於信號處理內 `await log.clear()` | Node process.html |
| K6 | 未 clear 即丟棄之實例不會被回收(D23)→ 每個實例皆須 clear | 讀碼 |
| K7 | TerminateProcess/SIGKILL 當下尚未交給 worker 之緩衝救不回(D10) | — |
| K8 | `dist/formatter.umd.js`(與新增之 `dist/resolve-formatter.umd.js`)為 `getFiles(fdSrc)` 之副產物,不被執行期使用(D-8 保留) | `toolg/gDistRollup.mjs` |
| K9 | timeLimit 短於寫出所需時間(如 1ms)且 worker 尚未 READY 時,逾時分支 terminate 後 thread-stream 之 `flushSync` 可阻塞主緒至多 10 秒並報 `_flushSync took too long (10s)`(經 R8 轉發,不殺宿主),該批 log 遺失;README 只載明逾時可能遺失與 stderr 註記(`README.md:66`) | run02 實測(`tmp/accept-impl.log`;`unit-lifecycle` 之 R11 READY 前案只斷言存活與註記) |
| K10 | 建立後經 I/O 等待(如 `await fs.promises.readFile`)才掛上之 `'delete'` 監聽器收不到首批事件(首次清理已於下一輪次執行);同一輪次內(同步或經 `await` 已完成之 Promise)掛上者收得到(R20) | run04 實測(`tmp/probe/run04-firstclean.mjs` 之 io-await:dels 0、舊檔已刪) |
| K11 | `getStats().recent[].msg` 不還原 pino 之 printf 式插值:`log.error('x %s', 'y')` 寫出 `x y`,統計為 `x %s`(還原須 `util.format` 或 pino 內部依賴,前者須改 `toolg/gDistRollup.mjs` 之 external 與 globals,該檔依 dspec 不由本規則改動;使用端之呼叫皆為物件形式不受影響) | R23 規則三;`test/unit-stats.test.mjs` 之 %s 案 |
| K12 | 傳給 log 方法之物件,其 `event`、`msg`、`err.message` 會被統計多讀一次(pino 之外);存取器屬性有副作用者多觸發一次 | R23 規則三;`test/unit-stats.test.mjs` 之存取器案 |
| K13 | `errorByEvent` 之不同 event 超過 100 個時併入 `'(other)'`,與真名為 `'(other)'` 之 event 併計 | R23 規則四;`test/unit-stats.test.mjs` 之有界案 |
| K14 | **已解決(2026-12-07 sl916b,主控裁定改)**:傳給 log 方法之**第 2 引數或 `msg` 值為 `Error` 物件**時,pino 原寫出之 `msg` 為物件 `{}`(`JSON.stringify(Error)`,內容遺失),而 `getStats().recent[].msg` 取其 `message`,與 R23 規則三不一致;現寫出與統計皆為其 `message` 字串(`message` 非字串或讀取拋錯為 `''`),寫出經 pino `serializers.msg`(`serializeMsg`),與統計共用 `errMsgText`。殘留限制:跨 realm 之 `Error`(如 `vm` 環境,非 `instanceof Error`)維持寫出 `{}`、統計 `''`(與一般非文字物件同);K11 不變 | R23 規則三;`test/unit-stats.test.mjs`「R23規則三: 值為Error物件之第2引數或msg」案 |
| K15 | **已處理(2026-12-09 sk1209,R25)**:相依之 `end()` 放棄(worker 於 10 秒內消化不完)時,不呼叫 `clear()` 之退出原本離開碼 0 且無任何訊息;現於 stderr 印固定訊息。**殘留限制**:①資料仍會遺失(10 秒上限屬相依),訊息只表示「未能確認寫出完成」,不分原因、不附筆數,亦不代表一定缺漏;②`clear()` resolve 不保證完整落盤(放棄時有 stderr `w-syslog transport error` 與 `writeError`;逾時分支有 stderr 註記),須知是否完整者於 `clear()` 前監聽 `writeError`;③被信號或強制終止者無任何掛勾可印(K5、K7);④READY 前之 `flushSync` 逾時仍使離開碼非 0(既有行為不變);⑤先於 logger 註冊之 `'exit'` 監聽器呼叫 `process.exit()` 者,其後之退出掛勾(含 pino 之寫出與本訊息)皆不執行(改前改後皆 0 筆,2026-12-09 探測;本套件於 `'exit'` 最前之掛勾只能得知「開始結束」,無從得知其後之掛勾是否執行);⑥相依之等待迴圈於第 10 次(約 9～10 秒)恰寫完時仍報逾時,此窗內可能印訊息而資料完整(讀原始碼推得,未重現);⑦相依之 `flushSync` 於退出掛勾內拋錯時,其後之掛勾(含其他實例之寫出)不執行(相依之既有行為,未改) | R25;`test/unit-exit.test.mjs`;修前實測 2026-12-09 sl1209(7299/20000,stderr 空) |
| K16 | **已處理(2026-12-09 sk1209,R8 規則五、R25 規則四)**:寫檔失敗之後緊接 `clear()` 或自然退出時原本 `writeError` 與 stderr 皆無,現皆通報。**殘留限制**:①內層串流失敗後、重開檔前寫入之紀錄不另通報(同一串流只回報一次);②結束時尚未送達之失敗逾 8 次者,只有最近 8 次有內容與 `writeError`,其餘只在 stderr 記次數;③補發之 `writeError` 監聽器於 `'exit'` 事件內同步呼叫,只有同步工作生效,於其中呼叫 `process.exit()` 會略過其後才加掛之 `'exit'` 監聽器(各實例之寫出已在前完成);④補發之 stderr 行只含 `message`(主緒收到回報時所寫者含錯誤之欄位);⑤打包版主程式配到舊版 `src/formatter.mjs` 時(R6),緊接結束前之失敗仍無聲(舊 formatter 不寫共享記憶體) | R8 規則五、R25;`test/unit-exit.test.mjs` 之 K16 各案 |

## 五、破壞性/可見行為變更紀錄(供發布說明)

| 日期 | 規則 | 變更 | 影響 |
|---|---|---|---|
| 2026-10-14 | R1~R5、R7、R16 | dist 由「載入即 ReferenceError」變為可用;被下游打包後可寫出 | 修復 |
| 2026-10-14 | R8(D-3 (c))、R19 | 寫檔失敗與 transport 致命錯誤由「殺宿主」改為「觸發 `writeError` 事件(payload Error)+ stderr」;`'error'` 事件維持只表示呼叫 `log.error()`;clear 後再寫仍殺宿主(run03 由 run02 之 `'error'` 改名,未發布過) | 行為變更(使用端可監聽 `log.on('writeError', ...)`) |
| 2026-10-14 | R12 | `WSyslog()` 新增同步拋錯:timeZone 無效、fdLog 不可建立、formatter 解析不到、pino 為瀏覽器版 | 由非同步殺宿主改為可捕捉錯誤 |
| 2026-10-14 | R14(D-14) | fdLog 為 junction/symlink 時 cleanLogs 開始依 numKeep 刪檔(原本永不刪) | 以連結指向 log 資料夾之部署,升級後舊檔會被清到 numKeep |
| 2026-10-14 | R9、R10 | clear 不再經 flush;建立後即 unref | 一般情境不變;READY 前大量寫入由卡死/永不退出變為正常 |
| 2026-10-14 | R17 | cleanLogs 不再隨 chdir 改變目標資料夾 | 修復 |
| 2026-10-14 | R20 | 首次清理由「`WSyslog()` 內同步」改為「回傳後之下一個事件迴圈輪次(setImmediate)」;`clear()` 被呼叫即停止自動清理(原每小時計時器於 clear 完成時才停) | 建立後立即掛上之 `'delete'` 監聽器可收到首批事件;建立後同步檢查檔案者看不到首批刪除;建立後同一輪次內即 `clear()` 或 `process.exit()` 者不執行首次清理 |
| 2026-11-30 | R23 | 新增 `log.getStats()`、`log.resetStats()` 與選項 `opt.statsKeep`、`opt.statsIgnoreEvents`(純新增;`opt.debug`、`opt.funLog` 現亦被讀取,僅用於上列兩鍵之警告) | 未呼叫者行為、寫出內容、事件全集不變(新舊對拍於同一行程以同一劇本比對輸出樹與事件全同,回傳物件之鍵只多 `getStats`、`resetStats`) |
| 2026-12-02 | R24 | `opt.fdLog` 給了而非非空字串(非字串、`''`、含 NUL)由「改用 `./_logs`」改為同步拋 `invalid opt.fdLog: …`(先於任何寫入);`opt.timeZone` 給了而非有效 IANA 時區名稱(含非字串、`''`)由「改用系統時區」改為同步拋 `invalid opt.timeZone: …`,原對無效名稱之 `w-syslog: invalid timeZone[<值>]` 改為不帶值之 V19 訊息;`opt.numKeep` 給了而非正整數(`0`、負、小數、`Infinity`〔原為永不刪〕、`'0x10'`、超出安全整數)由「改用 365 或 365*24(`Infinity` 等原被收下)」改為同步拋 `invalid opt.numKeep: …`;`opt` 給了而非一般物件(陣列、字串、類別實例、`Map`、原型為他物件者、已撤銷之 Proxy)由「視為未給」改為同步拋 `invalid opt: must be a readable object`;繼承之鍵不再被讀(`WSyslog` 與 `clear`);`clear` 之 `opt.timeLimit` 為 `Infinity`、`'0x10'`、超過 2147483647 者由「傳入 `setTimeout` 而於 1~16 毫秒逾時」改為改用預設 60000;`opt.interval` 非 `'day'`、`'hr'` 仍為 `'day'`,`opt.debug` 為 true 時新增警告;新增 `clear` 之 `opt.debug`、`opt.funLog`;`fdLog` 不可建立之訊息由 `w-syslog: can not create fdLog[<路徑>]` 改為 `w-syslog: can not create fdLog (code <系統錯誤碼>)`(或 `(exists and is not a folder)`),不帶路徑(2026-12-02 sl795b) | 有效輸入不變(58 案新舊對拍差異 0);下游 4 個 `srLog.mjs` 皆傳一般物件字面值與有效之 `fdLog`、`interval`、已 `cint` 之 `numKeep`,不受影響(僅 `logNumKeep` 為 `'Infinity'` 之設定會由「永不刪」變為拋錯,見報告〈下游影響〉);README〈Breaking changes〉同步 |
| 2026-12-07 | R12 規則二、R8 規則一、R24 規則五 | 日期鍵(log 檔名之日期與小時)改由 wsemi `datems2strTZ`／`datems2str` 取得(SL1):系統時區有夏令時間而 `opt.timeZone` 相異時,`timeZone` 牆鐘落於系統春季空窗(如系統 `America/New_York`、`timeZone` `Asia/Taipei`,台北 2026-03-08 02:00~02:59:59.999)之那一小時,hr 檔名由 `T03`(偏 1 小時)改為 `T02`;系統曾整日被跳過之日(如系統 `Pacific/Apia` 之 2011-12-30)day、hr 之檔名由 12-31 改為 12-30;其餘時刻改前改後相同(含秋季重複小時);formatter 被直接以無效 `timeZone` 呼叫(`WSyslog()` 已先拒,不可達)之錯誤訊息由 `Invalid time zone specified: <值>` 改為 `w-syslog formatter: invalid timeZone`(不帶值);`fdLog` 不可建立之訊息所附錯誤碼(SL4)改只取 wsemi `getDiagBriefErr` 白名單內之系統錯誤名(該白名單 68 個,改前之格式判定可通過 160 個名稱,其中 92 個不再附碼,無新增者);其餘 SL2、SL3、SL5、SL6、SL7、SL8 為行為保持之改寫(SL3 `fsExists` 於 `lstat` 拋非 ENOENT／ENOTDIR 之錯誤時改以 `stat` 判定、Windows 具名管道路徑回 false,此等邊界與舊 `lstatSync` 加 `catch` 不全相同,實務路徑罕見);外審後(2026-12-07,`go-deepseek`):補 `test/unit-fdLog.test.mjs` 1 案(替換 `fs.mkdirSync` 注入 10 種錯誤碼,確定性驗 SL4 白名單兩向,不隨平台)並使原固定訊息案依白名單判定附碼與否、`unit-timeZoneDst` 末案容忍初始化與寫入跨整點、README 與帳本之敘述(「只用 Intl」→指定時區用 Intl、系統時區用內建 Date 本地欄位;58 案對拍之適用範圍;格網系統 6 種;R22 行號)校正 | 有效輸入之檔名與內容不變,僅上列系統空窗或跳日時刻之檔名更正(新舊對拍 16,170 案:改前 147 案與標準答案不符且皆落於系統空窗或跳日,16,023 案相同,改後 0 案不符);本輪盤查之下游使用端皆不傳 `timeZone`(取系統時區,該路徑改前改後之檔名相同),不受 SL1 影響,見報告〈下游影響〉;README〈Breaking changes〉同步 |
| 2026-12-07 | R23 規則三、K14 | 傳給 log 方法之第 2 引數或 `msg` 值為 `Error` 物件時,log 檔寫出之 `msg` 由物件 `{}` 改為其 `message` 字串(`message` 非字串或讀取拋錯為 `''`),與 `getStats().recent[].msg` 一致(sl916 之特徵測試所釘住之不一致,主控裁定改);其餘值之寫出不變,`Error` 為第 1 引數者(寫入 `err` 鍵、`msg` 為其 message)不變;另 README 範例輸出之作者主機名稱改為中性名稱(去識別,非行為變更) | 讀取該 `msg` 欄位當物件者須改讀字串(一般使用端不讀);未傳 `Error` 值者之寫出逐位不變(L3 對拍:60 個呼叫形式中 45 個非 Error 形式輸出樹相同、15 個 Error 形式僅 `msg` 欄位依預期改變);README〈Breaking changes〉同步 |
| 2026-12-09 | R25、R8 規則五(K15、K16) | ①行程結束中未能確認寫出完成時,stderr 新增固定訊息 `w-syslog: process is exiting before all logs were confirmed written, …`(原離開碼 0、無任何訊息;不改離開碼);②寫檔失敗後緊接 `clear()` 或自然退出者新增 `writeError` 與 stderr `w-syslog formatter error`(原無聲);結束中補發者於 `'exit'` 掛勾內同步呼叫監聽器;③formatter options 新增 `sabFail`(`SharedArrayBuffer`;舊 formatter 忽略之,新 formatter 未收到者不動作);④`w-syslog formatter error` 行改由主緒寫至 `process.stderr`(文字相同,不再由 worker 寫);⑤首個實例於 `process` 掛 2 個 `'exit'` 監聽器並同額調高 `setMaxListeners` | 寫出之檔案內容、檔名、分檔、清理與公開 API 簽章不變;資料完整時無新輸出;以 `writeError` 監聽器做非同步通知者於結束中收不到其非同步工作之結果;README〈Errors〉〈Breaking changes〉同步 |
| 2026-12-15 | R23 規則六 | `opt.statsIgnoreEvents` 含存取器元素者整個視為未給(不呼叫該存取器;原呼叫一次並採用其回傳值) | 一般陣列不受影響 |