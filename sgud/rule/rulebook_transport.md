# 規則帳本:打包、transport 與結束

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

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

### R9 `clear()` 不得依賴 `log.flush(cb)` 或 transport 之 `ready`

- 理由:thread-stream 4.2.0 於 READY 前同步寫入 >~4MB(門檻非單調)時 READY 交握之等值等待永不成立(`thread-stream/index.js:175-178`),`flush(cb)` 經 `requestWorkerFlush` 等 ready(`:417-433`)而永不回呼;cur 之 clear 因此等滿 timeLimit 後崩潰。`end()` 不依賴 ready 且內含 flushSync(`:303-310`、`:540-583`)。
- 規則:收尾一律為「已 closed/destroyed 則立即收尾;否則 `once('close')` 後直接 `transport.end()`」;與 pino exit 掛勾同樣不依賴 ready(同語意之收尾路徑行為一致)。
- 規則二(冪等,2026-12-28 sl1726,晚於 1.0.111):`clear()` 之 Promise 於讀取其 opt **之前**建立。opt 之存取器與 `funLog` 屬使用端之碼,其內再呼叫 `clear()` 者須取得同一 Promise、只收尾一次、採外層之 `timeLimit`;先讀 opt 者,內層所得之 Promise 永不 resolve 且 `transport.end()` 呼叫兩次。讀取 opt 不拋錯(`getOptReader` 無嚴格鍵時),故先建立不致留下永不 resolve 之 Promise。盤點:`git grep -n "genPm()" -- src`(判準:1 處,緊接 `pm !== null` 之判斷、先於 `getOptReader('w-syslog clear'`)。測試:`test/unit-clear.test.mjs`「讀取clear之opt期間再呼叫clear()」2 案。
- 盤點:`git grep --untracked -nP "^(?!\s*(//|\*)).*\.flush\(" -- src`(排除註解行;判準 0 筆)
- 測試:`test/unit-lifecycle.test.mjs`「READY 前大量寫入後 clear」(2 案,約 4.1MB、約 5.9MB)。**判準(2026-12-29 sy1839,第 971 項)為兩個可觀察之條件,與機器速度無關**:①`clear()` 返回當下 transport 之 `end()` 已呼叫(子程序印 `END-CALLED true`;等 `flush(cb)`／`ready` 而卡住者為 false);②transport 發出 `'close'` 後一輪 `setImmediate` 內 `clear()` 已完成(`RESOLVED-AT-CLOSE true`;另等其他事物者為 false)。**逾時註記之有無不再作判準**:`clear()` 內之 `end()` 為同步呼叫,相依於其中等 worker 消化,每次至多 10 秒、緩衝逾 4MB 者分多次各等一次,合計可久於測試所給之 `timeLimit`(30 秒);其後計時器先於 `'close'` 到期而印逾時註記,此時 `clear()` 並未卡住,舊判準卻判為卡住(以放慢之 worker 重現:舊判準紅、新判準 pending)。逾時註記或 `took too long` 出現時資料可能遺失,於上列兩條件斷言後略過筆數(pending,不計為通過)。`timeLimit` 與 90 秒殺行程上限皆未放寬。以下為 2026-12-08 sl1015 之判準與其依據,其中「不含該註記」一項已由上列取代。**判準(2026-12-08 sl1015)不看牆鐘秒數**:clear 卡在 `flush(cb)`／`ready` 時只能由逾時分支結束,該分支必於 stderr 印 `w-syslog clear: timeout, worker terminated, some logs may be lost`(`src/WSyslog.mjs` 之逾時回呼);正常完成路徑(`transport.end()` → `'close'`)不印。故主斷言為「離開碼 0 且未被殺、stdout 有 `CLEAR-MS`(clear 已 resolve)、stderr 不含該註記、筆數完整」;`CLEAR-MS` 只附於失敗訊息供診斷,不作判準。筆數不是區分卡住之訊號(卡住之變異下資料已同步寫出,筆數仍完整)。**筆數完整受相依套件之上限約束**:thread-stream 之 `end()` 等 worker 消化至多 10 秒(`thread-stream/index.js:559-573`,每次 `Atomics.wait` 1 秒、第 10 次即 `destroy(stream, new Error('end() took too long (10s)'))`),機器過載使 worker 於 10 秒內消化不完約 4~6MB 時,clear 仍經 `'close'` 之正常路徑收尾(不印逾時註記),但資料遺失,stderr 印 `w-syslog transport error: Error: end() took too long (10s)`(負載實測:筆數 389~1328/14000,見 sl1015 報告)。此與舊牆鐘門檻(10 秒)偶發轉紅之耗時(實測 10379、10471、10745 ms,皆在 10 秒略上)吻合,推定為其成因(當時之 stderr 未保留,未直接證實;重現負載下 `CLEAR-MS` 12~13.6 秒且全數帶該標記)。故該標記出現時測試於斷言完「未經逾時分支、宿主存活、clear 已 resolve」後 `this.skip()`(pending,不計為通過)而不斷言筆數;標記不出現時筆數必須完整。子程序傳 `timeLimit: 30000` 作防卡死之寬鬆保護(約為全庫滿載實測最大值 10.7 秒之 3 倍,遠低於 clear 預設 60 秒與 `runNode` 之 90 秒殺行程上限;卡住時以逾時註記判紅,非以該值判紅)。該註記之存在由同檔 R11 兩案(`timeLimit: 1`)作正例佐證。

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

### R13 transport target 一律傳 file URL

- 理由:pino 對非 `file://` 之 target 以 `'file://'+字串` 相接未編碼(`pino/lib/transport-stream.js:16`),路徑含 `%zz` 即 `URIError`。
- 規則:`target: pathToFileURL(fpFormatter).href`。
- 盤點:`git grep -n "target:" -- src/WSyslog.mjs`
- 測試:`test/unit-pathchars.test.mjs`(`#`、`%41`、`%zz`、空白)。

### R15 formatter 之 `final` 不可對已 destroyed/errored 之內層串流呼叫 `end`

- 理由:會得 `ERR_STREAM_DESTROYED`,經 thread-stream 升級為主緒錯誤(run01 複審第 21 項)。
- 2026-12-28 sl1726 起 `final` 不論有無呼叫 `end`,一律等全部內層串流 `'close'` 才回呼(R8 規則五);`end` 不帶回呼。
- 盤點:`git grep -n "final(callback)" -A 8 -- src/formatter.mjs`
- 測試:`test/unit-fdLog.test.mjs`「資料夾被換成檔案後結束無 ERR_STREAM_DESTROYED」。

### R16 `w-syslog/src/formatter.mjs` 必須可由套件名深層解析

- 規則:R4 之 (b)(c) 依賴之;日後若於 `package.json` 加 `exports`,須含 `./src/*`(否則依 Node exports 規則 `ERR_PACKAGE_PATH_NOT_EXPORTED`,全部落到 (d))。
- 盤點:`node -e "console.log(require('./package.json').exports)"`(判準:undefined,或含 `./src/*`)
- 測試:`test/unit-bundle.test.mjs` 之下游打包案(以模組解析取得 formatter)。

### R20 自動清理之時序:首次清理延後到 `WSyslog()` 回傳後;`clear()` 被呼叫即停止自動清理(run04 裁示)

- 理由:原首次清理於 `WSyslog()` 內同步執行,其 `'delete'` 事件發出時尚無監聽者——承諾發事件、首批卻不可觀察之契約缺口(run03 §0.6 第 2 點;HEAD 即如此)。
- 規則一:首次清理以 **`setImmediate`** 排到下一個事件迴圈輪次。理由:它晚於本輪同步碼與其後全部 microtask(含 `await` 已完成之 Promise),建立後同步或經此類 await 掛上之監聽器皆來得及;`process.nextTick`/`queueMicrotask` 會先於 await 之後續執行而錯過;`setTimeout(0)` 有最小延遲且與 I/O、setImmediate 之先後不定。該 Immediate **不 unref**:建立後即結束之短命腳本仍會清理一次;Immediate 只撐到下一輪,不使行程懸置。
- 規則二:`clear()` 第一次被呼叫時(同步)即停止全部自動清理——取消尚未執行之首次清理(`clearImmediate`)並停止每小時清理(`clearInterval`);之後不再自動刪檔或發 `'delete'` 事件,亦不留懸置之計時器。兩者收斂在單一 `stopAutoClean`,不另寫第二處。**執行中之自動清理亦停**(2026-12-28 sl1726,晚於 1.0.111):`'delete'` 監聽器內呼叫 `clear()` 者,該次清理每刪一檔前看 `cleared`,其餘檔案保留、不再發事件。手動 `cleanLogs()` 不受限(使用者顯式呼叫;`test/unit-fdLog.test.mjs` chdir 案依賴),其監聽器內呼叫 `clear()` 者仍刪完。
- 規則三:首次、每小時、手動清理為同一個 `cleanCore(auto)`(自動者經 `cleanAuto` 傳 true,公開之 `cleanLogs` 傳 false),其本體全包 try/catch(讀夾失敗記 stderr `WSyslog cleanLogs error:`;單檔刪除失敗或 `'delete'` 監聽器拋錯皆略過並續刪下一檔),延後執行不改變錯誤處置,也不會在 Immediate 內拋出未捕捉例外。
- 盤點:`git grep -nE "setImmediate\(|clearImmediate\(|setInterval\(|clearInterval\(|stopAutoClean|cleanAuto|cleanCore\(" -- src/WSyslog.mjs`(判準,不計註解:首次清理只經一處 `setImmediate` 排程;`cleanAuto` 定義 1 處、使用 2 處〔`setImmediate` 之回呼內、`setInterval`〕;`cleanCore(` 呼叫 2 處〔`cleanLogs` 傳 false、`cleanAuto` 傳 true〕;`clearImmediate`、`clearInterval` 只在 `stopAutoClean` 內;`stopAutoClean` 只在 clear 開頭呼叫一次)。
- 已知限制:建立後經 I/O 等待才掛上之監聽器可能收不到首批事件(K10);建立後同一輪次內即 `clear()` 或 `process.exit()` 者不執行首次清理(前者為規則二、後者行程已結束)。
- 測試:`test/unit-cleanLogs.test.mjs`「首次清理於下一輪次執行」「首批事件:同步掛上」「首批事件:await 後掛上」「建立後立即 clear」、「首次清理／每小時清理之 delete 監聽器內呼叫 clear()」(每小時者以攔截 `setInterval` 取得其回呼)、「手動 cleanLogs() 不受 clear() 限制」。

### R21 「clear 後呼叫 log 方法」之文件(2026-12-28 改:兩個時段之行為已相同)

- 規則:JSDoc(`src/WSyslog.mjs` 之 `@returns`)與 README〈Usage〉須寫明:自呼叫 `clear()` 起,log 方法不寫出、不終止行程,首次以 stderr 一列與一次 `writeError` 告知(R8 規則四).
- 依據:run03 實跑(`tmp/probe/run03-events.mjs` 之 during-clear、after-clear)。
- 例外(讀碼推論,未實測):transport 已自行關閉(worker 以 0 結束且未發 `'error'`)時 clear 立即完成(`src/WSyslog.mjs` clear 之 closed/destroyed 分支),不存在「進行中」時段。
- 盤點:`git grep -n "writeError" -- README.md src/WSyslog.mjs`(判準:README〈Usage〉與 JSDoc 各有一句區分兩時段)。
- 測試:行為由 `test/unit-clear.test.mjs`「clear 之後」三案涵蓋.
