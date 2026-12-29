# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

## 一、打包與 dist(2026-10-14 審計 run01)

- **dist 從 1.0.0 起就不能載入**:git 歷史 33 版之 `dist/w-syslog.umd.js` 逐一 `require` 全部 `ReferenceError: Cannot access '…' before initialization`。成因是 rollup 對 umd/cjs 以 `require('url').pathToFileURL(__filename)` 取代 `import.meta.url`,卻不把 `__filename` 列入避讓名單(rollup 3.29.5 `dist/shared/rollup.js:13344-13351`;上游 4.64.6 相同),模組頂層之 `let __filename` 被墊片自我參照。升級 rollup 不能解。
- **同一 bundle 內任一模組頂層宣告 `__filename`,其他模組之墊片都會綁到它**(跨模組 TDZ)。所以「w-syslog 自己改名」救不了「下游自身也有頂層 `__filename`」之 bundle(w-web-sso/perm/api 之 `server/staLogs/staLogsCore.callWorker.mjs:8`)。
- **`import.meta` 只能用 `url`**:`import.meta.dirname`、`filename`、`resolve` 於 umd/cjs 輸出被換成 `undefined`(`resolve(...)` 變 `undefined(...)` → TypeError)。Node 官方現行推薦之 `import.meta.dirname` 寫法在本套件之打包路徑下同樣會壞。
- **「`require(dist)` 可載入」不是驗收**:只改名之變體可載入,但建立 logger 後約 0.1 秒主行程因 ThreadStream `Unhandled 'error' event`(找不到 `dist/formatter.mjs`)崩潰。驗收一律「建 logger → 寫一筆 → clear → 讀檔確認該筆」。
- **以自身套件名解析自己的檔,在本 repo 內必失敗**(package.json 無 `exports` 不能自我參照,`createRequire(...).resolve('w-syslog/src/formatter.mjs')` 於 src、dist、cwd 皆 `MODULE_NOT_FOUND`);必須先以「本模組上一層之 package.json name 為 w-syslog」定位套件根,打包後才退而用模組解析(本模組位置 → cwd)。
- **pino 一律不可被打包**:runin 預設 browser 時會打進 pino 瀏覽器版(無 `transport`,1.0.0~1.0.14 之 dist 即如此);runin nodejs 時 pino 之 `join(__dirname,'worker.js')` 指到 bundle 夾而崩潰。pino 官方 `docs/bundling.md:3` 即言不另產檔不能打包。
- **repo 內 `dist/` 只在發布時重建**(`script.txt:7`),測 dist 要由目前 src 以 rollupFile(同 `toolg/gDistRollup.mjs` 設定)建到暫存夾再載入;以現行 src 重建之產物與 repo dist 除 banner 外逐 byte 相同。單檔建置約 1.9 秒(本機)。(2026-11-02 依 dspec〈自有套件之發布與建置腳本〉撤「同設定另以 rollupFile 重建」之作法,改回標準寫法:測試以副本並指定 cwd 執行 `toolg/gDistRollup.mjs`,不另抽設定)
- `dist/formatter.umd.js` 只是 `getFiles(fdSrc)` 之副產物,無人引用;直接當 pino target 其實可用(CJS、相依內嵌)。
- 新增 `import { createRequire } from 'module'` 時,`toolg/gDistRollup.mjs` 之 globals/external 要加 `module`(前例 w-fetch-web),否則 rollup 印「could not be resolved – treating it as an external dependency」。

## 二、log 寫出與資料夾

- pino 之 exit 掛勾(`lib/transport.js:12-20,149-172`)使「不呼叫 clear」「`process.exit(0)`」「未捕捉例外」三種結束方式皆完整落地(實測 3000/3000);TerminateProcess 當下之緩衝救不回。
- **fdLog 不可建立時 `clear()` 照樣 resolve(假成功),隨後宿主崩潰**;**執行中 log 資料夾被刪,下一次切檔(下游預設每小時)宿主崩潰**——成因皆為 `src/formatter.mjs` 內層 `fs.WriteStream` 無 error 監聽、切檔不重建資料夾、`fsCreateFolder` 回傳值未檢查。Windows 上刪除開啟中之檔案所在資料夾會成功,其後寫入靜默遺失直到下次切檔。
- 相對 fdLog 一律依 `process.cwd()` 解析,主緒 cleanLogs 與 worker 一致;打包後亦同。

## 二之一、獨立複審後之教訓(2026-10-14)

- **自審之表一定有洞**:自認全盤(332 格)後交 opus 複審,仍被找出 29 項、2 項高嚴重度。漏洞集中在「量級」(只測到 3000 筆 ≈0.3MB)與「生命週期分支」(clear 之逾時、READY 前後)兩軸——下次建表必列「資料量相對於內部緩衝(thread-stream 4MB)」與「worker READY 前/後」。
- **上游 thread-stream 4.2.0 缺陷**:建立 transport 後 READY 前同步寫入 >~4MB(非單調;3.8MB、21MB 正常,4.1~11.8MB 卡)時,READY 交握之等值等待永不成立 → `ready` 永不為 true(`thread-stream/index.js:175-178`);`flush(cb)` 等 ready(`:417-433`)故永不回呼;pino 之 `onReady`(內含 unref)不執行 → 行程永不自然退出。繞道:收尾直接 `transport.end()` 等 `'close'`(end 不依賴 ready)、建立後即 `transport.unref()`;兩者皆實測有效(`tmp/probe/end-direct.mjs`、`natural-hang.mjs`)。
- `transport.worker.terminate()` 於 READY 前 → worker exit 0、無 error(未寫者丟失);READY 後 → exit 1、ThreadStream 發 `'error'`,無人接即殺宿主。terminate 前一律先掛 `'error'`。
- formatter 外層 Writable 之 `'error'` 監聽擋不住崩潰:thread-stream worker 另監聽 destination 之 error 並升級為主緒 `'error'`(`thread-stream/lib/worker.js:172-183`)。唯一匯流點是主緒 transport 之 `'error'`。
- 無效 timeZone(`Asia/Taipe`、`UTC+8`)在 worker 內才 RangeError → 殺宿主;要在 `WSyslog()` 以 `Intl.DateTimeFormat` 同步驗證。
- pino 對非 `file://` 之 target 以 `'file://'+字串` 相接未編碼(`pino/lib/transport-stream.js:16`),路徑含 `%zz` 即 URIError;target 一律傳 `pathToFileURL(fp).href`。
- wsemi `fsIsFolder` 以 lstat 判定,junction/symlink 回 false → cleanLogs 永遠略過(numKeep 失效);資料夾判定改 `fs.statSync().isDirectory()`。(2026-12-15:wsemi 已有 `followLink`,改為 `fsIsFolder(fd, { followLink: true })`,見 R14。)
- 同一 fdLog 被 2 個實例各寫 20000 行(~300B/行)會撕裂 2 行;3000 行不會。fdLog 要每實例專用。
- 繞道或修法之「無效」結論要看實驗前提:複審曾以「等 ready 後再 flushSync+end」判定繞道無效,但 bug 正是 ready 不來,實驗不成立。

## 二之二、實作(run02,2026-10-14)之教訓

- **工作樹行尾不一致**:`src/`、`toolg/`、`README.md`、`g.mjs` 為 CRLF;`test/`、`package.json` 為 LF(索引一律 LF,`core.autocrlf=true`)。Edit 工具會保留原檔行尾;新檔依同資料夾慣例(src/toolg 轉 CRLF、test 用 LF)。檢查行尾用 node 以正則數 `\r\n` 與裸 `\n`;Git Bash 之 `grep -q $'\r'` 會誤判。
- **`'error'` 事件名與等級事件撞名**:`ev.error = wrap('error')` 原本就以 `'error'` 事件表示「呼叫了 log.error()」(payload `{ args }`);D-3 (c) 之寫檔失敗亦用 `'error'`,故以 payload 區分(失敗為 `Error` 實例,可 `instanceof Error`),JSDoc/README 載明。下游四套件 `srLog.on(` 0 筆。**此作法已於 run03 依主控裁示廢止,改用專用事件名 `writeError`(見〈二之三〉)。**
- **thread-stream 之 destroy 事件順序**:`'error'` 以 setImmediate 排程,`'close'` 可能經 `worker.terminate().then()`(microtask)先發出。若在 `'close'` 當下移除監聽,其後之 `'error'` 無人接即殺宿主——監聽須於 `'close'` 後再隔一個 setImmediate 才移除(仍早於「clear 後再寫」所排之錯誤,故該情境照樣殺宿主)。只在全套平行測試之負載下才重現(單獨跑過 3 次皆綠),時序類缺陷要在負載下多跑幾輪。
- **timeLimit 過小時之極端情境**:clear 呼叫 `end()` 時若 thread-stream 正在 `flushing`,`end` 延後執行;1ms 逾時先 terminate,其後 `end` 內之 `flushSync` 會阻塞主緒至 10 秒並拋 `_flushSync took too long (10s)`(已被 R8 之監聽接住,不殺宿主,但該批 log 遺失)。測試只斷言存活與 stderr 逾時註記,不斷言筆數。
- **錯誤經 worker 回報主緒**:thread-stream README〈Emit events〉之 `parentPort.postMessage({ code: 'EVENT', name, args })` 為正式協定;formatter 只在 `workerData.workerData.$context.threadStreamVersion` 存在時才發(避免在 mocha 等其他 worker 環境誤發);其他 code 會被主緒 destroy。
- **下游驗證之作法**:把下游之 `server/`、`src/`(或其所需子夾)、`package.json`、`toolg/gDistRollup.mjs` 複製到 `./tmp/downstream/<p>/`,`node_modules` 以 `fs.symlinkSync(target, link, 'junction')` 逐一指向下游之 node_modules(唯 w-syslog 放新版副本),以其 gDistRollup 原樣打包;收尾以 `fs.unlinkSync` 逐一移除 junction 並回驗下游 node_modules 之項目數不變(本機實測 unlinkSync 與遞迴 rmSync 皆不跟隨 junction)。w-web-task 以空 Bearer 權杖 POST `/api/main` 即觸發其 `verifyConn` 之 `srLog.error`,可證 logger 實際寫出。
- 探測腳本若依賴原型才有之輸出(如 `[probe] formatter`),換成正式碼時要改判準,否則全部誤判 FAIL。
- eslint 對資料夾須加 `--ext .mjs,.js`;盤點未提交之新檔用 `git grep --untracked`。
- **報告初稿要逐句回驗產物再交**:run02 初稿有 4 處憑記憶寫成之措辭(「已列入 README」實際只寫了一半、結束路徑之「強制終止」實為卡住後被 SIGTERM、下游 X1 之修法細節、帳本 K 編號未補),都是回頭讀 `tmp/*.json`、腳本、README 才抓到。對他 repo 之現況(是否已修、是否提交)只寫實測與 `git status` 看得到的。

## 二之三、run03(2026-10-14)之教訓:事件改名 `writeError`

- **對外事件一名一義**:新增對外事件前,先以 `git grep -nE "ev\.emit\(" -- src` 盤出事件全集(含六個等級名);同一事件名承載兩種語意、只能靠 payload 型別區分,是契約陷阱。run02 我已察覺撞名,卻照裁示字面實作、只在報告末段提報;派工模式下無法中途詢問時,這類「照字面做會留下契約陷阱」之點應在報告最前列為待裁示並附改名方案(新行為未發布前改名成本最低)。
- **測試 helper 先讀實作再用**:`test/tools/kit.mjs:182-184` 之 `hasMsg` 只比對 info(`level === 30`);拿它驗 `log.error()` 之列必為 false。驗非 info 等級之列改用 `kit.readLog(fd).rows` 直接比對 `level`。
- **修前紅之對象是「改動前之工作樹」**:前一輪改動未提交時 `git show HEAD:` 拿不到它,動工前先把 `src/` 複製到 `tmp/redgreen-<run>/src/`,再把新測試、`test/tools/kit.mjs`、`toolg/distRollupOpt.mjs`、`package.json` 放進同一副本;kit 以 `import.meta.url` 定位 repo 根,副本內之測試自動使用副本 src。(2026-11-02 依 dspec〈自有套件之發布與建置腳本〉撤,改回標準寫法:`toolg/distRollupOpt.mjs` 已移除,副本改放 `toolg/gDistRollup.mjs`)
- clear 進行中(end 已呼叫、detach 前)呼叫 log 方法:thread-stream 報 `the worker is ending`(`index.js:266-267`)→ `writeError`,該筆不寫出;clear 完成後呼叫才殺宿主。
- `WSyslog()` 回傳前已同步跑一次 cleanLogs,此次之 `'delete'` 事件無人能監聽(HEAD 即如此)。
- clear 逾時(READY 前、timeLimit=1)之 transport 錯誤訊息隨時序而異:run02 觀察到 `_flushSync took too long (10s)`,run03 觀察到 `the worker thread exited`;斷言只能看事件型別與存活,不看訊息。

## 二之四、run04(2026-10-14)之教訓:首次清理延後

- **建構時就要發之事件要延後,否則首批不可觀察**:原 `WSyslog()` 內同步跑 cleanLogs,其 `'delete'` 事件無人能收。延後用 `setImmediate`(晚於本輪同步碼與全部 microtask,建立後同步或經 `await` 已完成之 Promise 掛上之監聽器都來得及);Node 指南之慣例為 `process.nextTick`,但它先於 await 之後續執行。測試以 `await new Promise((resolve) => setImmediate(resolve))` 等一輪即可(同一 check 階段 FIFO)。
- **延後之工作要能被 clear 同步取消**:clear 第一次被呼叫就 `clearImmediate` + `clearInterval`,收斂在單一 `stopAutoClean`(原本 `clearInterval` 寫在 fin 內,是等 clear 完成才停),否則會在 clear 之後才刪檔、發事件。所有同步拋錯都在排程之前,失敗之建立不會留下 Immediate。
- **改時序前先盤「建立後同步斷言」之測試**:`git grep`/Grep `WSyslog(` 與 `numKeep` 列出全部建構點,逐一看斷言是否寫在建立後的同一段同步碼裡;本次只有 unit-cleanLogs 第 1 案依賴(其註解即寫明「init同步階段會跑一次cleanLogs()」),其餘以手動 `cleanLogs()` 驗證、首次清理被同一輪次內之 clear 取消。
- 監聽器在 I/O 等待之後才掛上就收不到首批事件(K10);`setTimeout(0)` 拋例外之行程,首次清理有沒有跑依 timers 與 check 階段之先後而定(主模組內不確定,實測兩種都出現)。

## 二之五、sys267(2026-11-02)之教訓:建置腳本回標準寫法後之測試

- **toolg 腳本以副本執行時,其 `import 'w-package-tools/...'` 由副本所在位置往上解析**:副本置於 `test/_tmp/<名>/pkg/`,上層即本 repo 之 `node_modules`,不必連結或複製套件。`rollupFile` 之 banner 讀 cwd 之 `package.json`,故副本須含 `package.json`。
- **external 設定不全不會使建置失敗**:Node 內建模組(如 `module`、`worker_threads`)漏列 external,建置離開碼仍為 0,rollup 只警告(實測 `"module" is imported by "src/resolveFormatter.mjs", but could not be resolved – treating it as an external dependency.`,於副本移除 `module` 後實跑),`w-syslog.umd.js` 之 UMD 標頭與 node 載入測試(U2~U9)皆不變、仍綠;只有 pino 漏列會讓載入失敗。要鑑別內建模組漏列,須斷言建置輸出無此類警告(`test/unit-bundle.test.mjs` 建置(R7) 首案),不能只靠載入測試。
- **變異證明之作法**:Write 一支暫存腳本(放 `./tmp/`,用畢即刪)於單一測試鎖內逐一改壞 `toolg/gDistRollup.mjs` 關鍵行(以 Buffer 保留 CRLF)、跑 `test/unit-bundle.test.mjs`(mocha json reporter 輸出到檔)、`finally` 還原並以雜湊回驗;8 次變異一次排鎖即可,不必每次各排一次(鎖等待約 2.5 分鐘)。

## 二之六、sw740(2026-11-30)之教訓:本輪統計(R23)

- **pino 寫出之 msg 先實跑探測再定取法,不憑讀碼推論**:實測(pino 10)第 2 引數非 undefined 者即 msg(含 `''`、`null`、物件,JSON 內 `msg` 鍵出現兩次、`JSON.parse` 取後者);`obj.msg` 為 `''` 或 `null` 時不退回 `err.message`(只有 undefined 才退回);Error 為第 1 引數時 msg 取第 2 引數否則其 message;`log.error(Symbol())` **不寫出任何列**(函數、陣列、`null` 寫出無 msg 之列)。測試以 30 種呼叫形式與 log 檔實際 msg 逐案比對,列數須相等(少一列即錯位,Symbol 須另案)。
- **opt 之陣列鍵以檢測當下之副本使用**:`getOptReader` 之 check 只回布林、其後 `rd` 回呼叫端原陣列;若之後再讀該陣列,存取器元素、稀疏陣列之空洞與呼叫端之後續變動皆會使「檢測之值」不是「使用之值」(K4、V11)。作法:check 內以單次迴圈取副本並驗證,經閉包取出副本(`snapIgnoreEvents`)。
- **「上限」變異須有「第 N+1 項恰在清單內」之資料**:首版之 101 項清單其項皆不等於被記錄之 event,「不限 100 項」之變異存活(M25);改為第 1 項即被記錄之 event 後轉紅。
- **L3 對拍之假時鐘由腳本明確推進**:新版多呼叫 `Date.now()`(統計之 `time`、`startTime`)時,以呼叫次數遞增之假時鐘會使 pino 列之 `time` 位移而假紅;Error 之 `stack` 與事件 payload 內之夾名路徑須固定或正規化(兩次執行之呼叫堆疊行號不同);兩版於同一行程各跑一遍可免 `pid` 之差異。先以「多一檔、少一檔、改一個數字、多一事件」驗工具,再以產品變異(改動呼叫端之物件、多寫一檔、多觸發一事件)驗其鑑別力。
- **eslint(standard + stroustrup)之測試寫法**:單行存取器 `{ get() { throw … } }` 報 brace-style(改 `get: () => boom(…)` 或多行)、`Map.prototype.set` 之暫時注入報 no-extend-native、包裝物件報 no-new-wrappers,後兩者以行內 `// eslint-disable-next-line` 並於注入處 `finally` 還原。
- **新增大段碼後帳本站點行號全位移**:以 Grep 各錨點求新行號,Write 一支腳本逐列、逐項取代(每項須於該列恰出現一次,先全驗後寫),事後以 `sed -n` 抽查;`sed -i` 被守門 hooks 擋。Edit 工具對 CRLF 檔之多行錨點亦可匹配並保留行尾(事後以腳本數 CRLF 與裸 LF 驗)。
- 變異以**鏡像根**(`./tmp/` 下之副本,只複製檔案,模組由上層 `node_modules` 解析)進行,repo 之 `src` 不被改動並以雜湊回驗;單批不超過約 14 項(每項約 20 秒,含鎖等待),以免超過前景指令時限。

## 二之七、sl789(2026-12-01)之教訓:改用 wsemi `rd.int`

- **鏡像根須含 `package.json`**:`resolveFormatter` 以套件根(`package.json` 之 `name`)定位 `src/formatter.mjs`,鏡像只放 `src`、`test` 時全部案以 `can not resolve transport target` 失敗——屬鏡像所致,不是修前紅;R7 建置案另需 `toolg/`(無則記為鏡像所致)。舊版 wsemi 放鏡像根之 `node_modules/wsemi`(`npm pack wsemi@<舊版>` 解開),其餘相依由上層 `node_modules` 解析。
- **依賴之行為改變(非本庫改碼)亦補案並以修前紅驗**:wsemi 1.9.91 之 `getOptReader` 改為只讀一般物件之自有屬性、讀取拋錯於 debug 時亦警告;補之案以「HEAD 之 `src` + wsemi 1.9.90」之鏡像根跑須轉紅。一案內多個獨立述語(V4 與 V11)先拆成兩案,否則首個斷言即停、後段之鑑別力未證。
- **`rd.int` 換掉 `Number(rd(…, iseint…))` 為等價改寫**:`iseint` 有效之值 `cint` 與 `Number` 結果相同(`-0` 正規化為 `0`);「改回不轉換之 `rd`」之變異存活,因 `statsKeep` 只用於與數字之關係比較(隨機對拍 20 萬筆差異 0),同 sw740 之 M22。
- 寫測試前先讀本檔(二之六已記單行存取器之 brace-style,本輪仍重犯一次,由 eslint 攔下)。

## 二之八、sl795(2026-12-02)之教訓:其餘 opt 鍵改經 `getOptReader`(R24)

- **嚴格鍵之 `rd.strict` 對非一般物件之 opt 一律拋,不論該鍵有無給**(wsemi `getOptReader` 規則 5):讀 `fdLog` 即使 `WSyslog(opt)` 之 opt 為類別實例、陣列、字串、Map 皆拒收(`invalid opt: must be a readable object`),故 sl789 之 V4 案(原型為他物件之 opt 照讀)須改為拒收案;「繼承之鍵不讀」改在子程序暫置 `Object.prototype` 之鍵、呼叫後立即移除來驗(一般物件之繼承只能來自 `Object.prototype`)。
- **會把預設 `./_logs` 寫進工作目錄之案(fdLog 無效、opt 非物件、全未給)一律子程序、以夾具資料夾為 cwd**:修前版不拋錯而照寫預設夾,在 mocha 之 cwd(repo 根)會汙染版控外之 `_logs`;子程序內逐案記錄工作目錄新增之項目後刪除,使各案獨立。子程序須自行結束(`killed` 為 false),可同時證明拒收後未留 worker 或計時器。
- **「不回顯輸入值」不可用 `includes(輸入)` 斷言**:固定訊息之範例 `'Asia/Taipei'` 含輸入 `'Asia/Taipe'` 為子字串;改以兩個不同輸入得同一固定訊息、並以含 `SECRET` 字樣之輸入驗無字樣。
- **`ispint` 與 `iseint` 於邊角不同**:`ispint(Infinity)`、`ispint('0x10')`、`ispint(2**53)` 為真(依數學定義),`cint(Infinity)` 為 `Number.MAX_VALUE`——舊 `numKeep: Infinity` 實為「永不刪」;`iseint` 皆為假。`setTimeout` 之延遲逾 2147483647 時 Node 改為 1 毫秒(`TimeoutOverflowWarning`),舊 `clear({ timeLimit: Infinity | 3e9 })` 使逾時分支立即終結 worker。改讀法時先以兩判斷函數對邊角值並列實測,再定嚴格或寬鬆。
- **鍵之分類看「改用預設會不會使輸出靜默錯位」**:`timeZone` 改用系統時區使紀錄落入另一時區之檔(錯位,嚴格);`interval` 改用 `'day'` 只使分檔變粗、檔名仍反映實際粒度(寬鬆);`numKeep` 決定刪檔時機(嚴格,同批 tweqmp `timeToleranceRemove`);`clear` 之 `timeLimit` 預設較寬、不損資料(寬鬆)。逐鍵表在帳本 R24。
- **`timeLimit` 之逾時案之耗時**:規則帳本 K9 指 `timeLimit` 極短且 worker 未 READY 時 `flushSync` 可阻塞主緒至多 10 秒;本輪 `clearTl.mjs` 子程序含 3 個有效之 1 毫秒案,修前版鏡像根跑 `--grep R24` 之 3 檔全程 23 秒、新版約 17 秒,未見 10 秒阻塞,但子程序時限仍給 170 秒以防之。
- **L3 對拍之輸出比對勿比位元組數**:寫出之 log 列含 pid 與時間,pid 之位數隨行程而異,逐位元組比對使 58 案全判不同(工具缺陷,非行為差異);改比各列之 `level/event/msg`,預置之舊檔仍比位元組數。連跑兩次須先為 0 差異,再以「多寫一檔」「多刪一檔」「改一個數字」驗工具(皆須 >0)。
- **變異腳本之成本**:17 項約 4.5 分鐘(單一 `--lock` 內逐項跑 `--grep R24` 之 3 檔、每項約 15~20 秒);腳本以副本根為 cwd、錨點須恰出現 1 次、跑完刪除副本根。M7(`numKeep` 不經 `cint`)為等價——`numKeep` 只用於 `files.length - numKeep`,JS 算術對數字字串與 `cint` 同為 ToNumber(隨機對拍見 state)。

## 二之九、sl795b(2026-12-02)之教訓:`fdLog` 不可建立之訊息不帶路徑

- **wsemi `fsCreateFolder` 之失敗形狀**(實探,1.9.93):路徑位於檔案之下 → `{ error: Error }`,其 `message` 為固定詞彙 `operation failed (code ENOTDIR)`、`code` 為字串;路徑已存在而為檔案 → `{ error: '字串' }`(無 code);成功 → `{ success }`。連結(junction/symlink)已存在時 `fsIsFolderCore` 以 lstat 判為非資料夾而回 error 字串,但本庫以 `statSync` 之 `isFolder` 為準(R14),故**不可只看 `error` 是否存在**,仍須先看 `isFolder`,再以 `error.code` 組訊息。
- **預期之錯誤碼在測試內以同一路徑直接 `fs.mkdirSync` 取得,不寫死平台之碼**(本機與 POSIX 皆為 `ENOTDIR`,但以實取為準);不回顯之斷言用含 `SECRET` 字樣之路徑段、並以三種路徑寫法(絕對、相對、更深)得同一訊息驗證。
- 錯誤碼之格式守門(`^[A-Z][A-Z0-9_]{0,63}$`)為防禦性分支:Node 之 134 個 `os.constants.errno` 名稱皆符合(最長 22),故「不驗格式」之變異存活為等價;守門之意在不讓非 Node 來源之 `code` 帶入訊息。

## 二之十、sl916(2026-12-07)之教訓:日期鍵改 wsemi 時區函數(R12 規則二)

- **dayjs 之 `tz()` 於系統時區夏令空窗偏 1 小時之機制**:外掛先以 Intl 得目標時區之牆鐘字串,再以 `new Date(字串)` 於**系統時區**解析以求偏移;目標牆鐘落在系統春季空窗(該牆鐘於系統時區不存在)時被往後推一小時;系統曾整日被跳過之日(Pacific/Apia 2011-12-30)則整日偏移。wsemi `datems2strTZ`／`datems2str` 由時刻取牆鐘欄位與偏移(指定時區以 Intl、系統時區以內建 Date 本地欄位),不經系統時區解析字串,無此問題。
- **多時區測試之寫法**(同 role-coder-for-test §12):以子行程之 `env.TZ` 指定系統時區並**斷言偏移確已生效**(`offJan`、`offJul`、空窗那一小時、跳日皆自子行程回報後斷言,否則 TZ 沒生效時測試假綠);假時鐘要同時覆寫 `Date.now()` 與無引數之 `new Date()`(dayjs 用後者);標準答案取自 `toLocaleString('sv-SE', { timeZone, hourCycle: 'h23' })`,與被測之 wsemi 為不同之呼叫路徑;真檔案之 L3 慢,測試內另備攔截 `fs.createWriteStream` 之快速模式,只回報檔名。
- **Node 之 `require.resolve` 遇上層目錄之 `package.json` 無效時自己就拋錯**(空檔、非 JSON):測「上一層 `package.json` 無法判為本套件」(R4 之 `isPkgRoot`)時,若讓模組自己之解析走過該目錄,測試於改前改後皆紅而非鑑別 `isPkgRoot`;須讓壞檔只在被測函數讀得到之路徑上(另設 cwd,斷言採用 `resolveFromCwd` 而非同層之誘餌檔)。
- **「行為保持」之改寫行可能落在未被測試覆蓋之分支**:SL8 以 `isstr` 換 `typeof` 之一行(`toText` 之 Error 分支)被 mutcheck 判存活(原無測試覆蓋),補特徵測試後才殺得掉;補測時發現該分支與 pino 實際寫出之 `msg`(`{}`)不一致(帳本 K14),屬既有行為、當輪不改、待裁示(sl916b 主控裁定改,已解決,見二之十一)。動手改寫前先 Grep 測試是否真觸及該行,可省下事後補案。
- **L3 對拍(輸出樹版)**:假時鐘下兩批寫入相隔 90 分鐘,每案雜湊整個輸出樹(檔名＋每檔內容 sha256);系統時區 4 種(含半小時夏令、跳日)× `timeZone` 5 種 × day/hr × 各轉換點前後與系統空窗之牆鐘,900 案:882 案新舊輸出樹全同、18 案不同且皆為舊碼與標準答案不符(新碼 0 不符);以「多寫一檔」「少寫一檔」「改一個數字」三變異驗工具,各判該案不同。
- **SL4 之白名單差異以全集量化**:改前之格式判定(`^[A-Z][A-Z0-9_]{0,63}$`)可通過 Node 已知之 160 個錯誤名,wsemi `getDiagBriefErr` 白名單只收其中 68 個,92 個不再附碼(`UNKNOWN`、`ENXIO`、`EOF`、`WSA*` 等),無新增;測試之「固定訊息案」前提須改為「所取之碼須在白名單內」,否則在不同平台取得白名單外之碼時案會假紅。

## 二之十一、sl916b(2026-12-07)之教訓:Error 值之 msg 寫出與統計一致(K14)

- **pino 之 `serializers.msg` 同時作用於「msg 參數」與「物件之 `msg` 欄位」**(pino 10.4.0 `lib/tools.js` 之 `asJson`:物件欄位走 `serializers[key]`、msg 參數走 `serializers[messageKey]`),故 `(obj, err)`、`(null, err)`、`(undefined, err)`、`{ msg: err }`、`(err, err)` 之第 2 個皆經它;序列化器於主緒執行(transport 之 worker 只收到已成形之 JSON 行),不受 worker 影響。序列化器拋錯會使 log 方法拋錯,須自帶 `try/catch`(已撤銷之 Proxy 之 `instanceof` 亦會拋)。
- **寫出與統計共用同一函數**:寫出(`serializeMsg`)與統計(`toText`)共用 `errMsgText`(message 為字串者原樣、否則 `''`、讀取拋錯為 `''`),不各寫一份,日後才不會再分歧(R23 規則三)。
- **改前碼之鏡像根須有 `package.json`**:`WSyslog` 以套件根解析 transport 目標 `w-syslog/src/formatter.mjs`,只放 `src/` 之鏡像得 `can not resolve transport target`,全部形式皆為 harness 錯而看似「全不同」;複製 `package.json` 至鏡像根即可(`node_modules` 向上解析)。
- **特徵測試釘住之不一致,裁定改後直接反轉該案**:sl916 mutcheck 補之 K14 特徵測試(釘住「寫出 `{}`、統計為 message」),裁定改後把同一案反轉為斷言寫出與統計一致,並把 `forms` 全表加 Error 值形式(逐案對 log 檔),不另開新案;修前紅以起點快照之 `src` 跑新版測試(2 案紅,實測寫出之 `msg` 為物件)。
- **L3 對拍(WSyslog 層)**:60 個呼叫形式各建 logger 寫一則(非 Error 45、Error 15),輸出樹正規化 `time`、`pid`、`hostname` 後雜湊;非 Error 逐位相同,Error 形式之預期輸出由改前輸出機械推得(第 1 個 `"msg":{}` 換成 message 字串)而非手寫;改前跑兩次校準差異 0,工具以「多寫一檔」「少寫一檔」「level 數字改 1」三變異驗過。跨 realm 之 Error(`vm` 內)非 `instanceof Error`,維持舊行為(寫出 `{}`、統計 `''`)。
- **R9 計時案偶發**:`unit-lifecycle` R9 於全套平行負載下偶發逾 10 秒上限(sl916 首跑 10379ms、sl916b 首跑 10471ms 各一次;同輪另有 9514ms 之近限值),單跑 3/3 皆 4~5 秒,連跑全套另 3 次皆 114/114;與序列化器無關(20 萬次 `log.info` 之額外成本落在雜訊內:中位數 252 對 292 ms)。不放寬上限。(2026-12-08 sl1015 起判準改為完成路徑,不再有牆鐘門檻,見二之十二。)
- **主機名稱不入範例輸出**:JSDoc 與 README 之範例輸出用中性名稱 `example-host`;`docs/` 為發布列自 JSDoc 重建之生成物,現以 token 取代使其先與源頭一致(保位元組、換行不動)。

## 二之十二、sl1015(2026-12-08)之教訓:R9 之判準由牆鐘改為完成路徑

- **牆鐘門檻偶發轉紅之真因可能是相依之放棄路徑**:R9 舊判準「clear 須於 10 秒內完成」於全庫連動滿載時偶發轉紅(10379、10471、10745 ms,皆略逾 10 秒).thread-stream 之 `end()` 等 worker 消化至多 10 秒(`thread-stream/index.js:559-573`)即 destroy,stderr 印 `end() took too long (10s)` 且資料遺失——偶發之耗時恰落在此值略上,推定為同一成因(當時未保留 stderr,未直接證實).
- **改寫**:卡住(clear 依賴 `flush(cb)`／`ready`)只能經逾時分支結束,該分支必印 `w-syslog clear: timeout`;故主斷言為「未印該註記、離開碼 0 且未被殺、`CLEAR-MS` 有印(clear 已 resolve)」,`timeLimit` 30 秒只作防卡死.相依已放棄(印 `end() took too long`)時 `this.skip()`(pending,不計通過)而不斷言筆數;未放棄時筆數必須完整.
- **驗證**:現行碼 2/2(1.5、2.0 秒);鏡像根兩種卡住之變異(clear 改等 `flush(cb)`、改等 `ready`)皆轉紅(`CLEAR-MS` 約 5008 ms＝其 `timeLimit`,帶逾時註記,筆數仍完整 20000——筆數不是區分卡住之訊號);重現負載 3 輪(`clearMs` 12.6～14.3 秒)皆 2 pending、0 紅.
- **已知限制(非本項範圍)**:READY 前同步寫入數 MB 後 clear,於機器過載時遺失資料(負載實測 389～1328／14000 筆);成因在 thread-stream 之 10 秒上限,w-syslog 之收尾路徑正常.
- **派工備註**:本輪由 agy `claude-sonnet-5-5-high` 執行,約 30 分鐘時遇 agy 第三方額度上限(429)中斷,測試與帳本已改完、報告未寫;主控檢視差異與 `tmp/` 之實跑紀錄後收尾(本節與 state 由主控補寫).

## 二之十三、sl1209(2026-12-09)之教訓:R10 之放棄路徑不出聲,不能照抄 R9 之標記

- **同一相依上限、不同路徑、可觀察性相反**:`clear()` 路徑之 `end()` 放棄經事件迴圈發 `'error'`(stderr 有訊息);自然退出路徑之 `end()` 在 `'exit'` 掛勾內同步等 10 秒,放棄後之 `'error'` 排在永不再轉之事件迴圈,stderr 全空、離開碼 0。照抄「stderr 含 `end() took too long` 即略過」之判法在 R10 永不成立。**比照他案之判法前,先在該案自己之路徑上重現一次、把 stderr 原文看過**。
- **併行加壓重現不了時改用延遲注入**:同時 8 個子程序滾動約 600 次,`end()` 最長 5.6 秒、0 次遺失;在鏡像根令 formatter 每 100 筆停 100 毫秒即確定性重現(7299~8499/20000)。同日稍後以同法再跑一批,背景 112 次有 7 次筆數不足(R10 定稿呈 pending),前後各批則為 0——併行加壓只能回答「這台機器此刻多容易發生」,修前紅與修後判法之穩定證據要靠延遲注入。加壓腳本須逐筆記下不足者之離開碼與 stderr,只印彙總時,偶然重現到的那一批就留不下細節。
- **過載標記由測試端觀察**:子程序腳本包 `ThreadStream.prototype.end`(呼叫原函數後讀 `writableErrored`,以 `fs.writeSync(2, …)` 寫出;退出中之行程只有同步寫入保證送出),並斷言該行必出現,使相依改版後判法不會靜默失效。取 `thread-stream` 須經 pino 之解析路徑(`createRequire(createRequire(<src>).resolve('pino'))`),才是被測者實際載入之那一份。
- **排除另一條同為 10 秒之路徑**:`flushSync` 逾時(`_flushSync took too long`)在 `'exit'`／`'beforeExit'` 內是拋錯,離開碼 1 且有 stderr(實測),與「離開碼 0、筆數不足」不符;故判定時以離開碼區分兩者,測試只對前者略過。
- **固定等待改事件時,unref 之 worker 撐不住行程**:子程序以 `await` 等 `writeError` 而無任何 ref 中之控制代碼,行程以離開碼 13(unsettled top-level await)結束;須另掛一個 ref 中之保護計時器(兼作上限)。事件以包 `log.emit` 取得,不註冊監聽器,才不改變「無人監聽」案之前提。
- **改事件同步時查出之產品行為(未修,K16)**:寫檔失敗之後緊接著 `clear()` 或自然退出,失敗回報完全不出現。起初只量了「建立後多久呼叫 `clear()`」而歸因於建立初期,固定寫入後之等待、改變建立後之時間後才看出關鍵是**寫入到收尾**之間隔。歸納限制條件前,把兩段時間各自單獨變動。
- **自己加的逾時會削弱既有案**:為子程序加 `execFile` 之 `timeout` 後,「應以非 0 退出」之案在逾時被殺時也通過;加逾時須同時斷言未被殺。
- **「等某狀態」不可用固定毫秒代**:R11 之 READY 後案以 500 毫秒充當 READY,worker 啟動慢時實際測到 READY 前;改讀狀態並斷言前提成立。
- **R11 兩案分不出有無 `'error'` 監聽**(帳本 R11):改壞實驗存活時先量實際發出了哪些事件,不要只看紅綠。

## 二之十四、sk1209(2026-12-09)之教訓:結束中之可觀察性(R25、K15、K16)

- **`'exit'` 內只有同步呼叫算數**:事件、`setImmediate`、worker 之 `postMessage`／`console.error` 全部不送達。要在結束時知道另一執行緒發生過什麼,用 `SharedArrayBuffer`(經 `pino.transport` 之 target options 傳入可共享;寫端先寫內容、後 `Atomics.add` 次數)。
- **取相依之放棄訊號不必加監聽器**:pino 之各條退出路徑(READY 前之 `process.on('exit')`、READY 後之 on-exit-leak-free、`beforeExit`)都經 transport 實例之 `flushSync`／`end` 方法,包實例方法即涵蓋,且與監聽器先後無關;`end()` 放棄時 `writableErrored` 同步可讀。
- **寫檔失敗要在寫入回呼就回報**:Node 之 Writable 先以錯誤呼叫寫入回呼,fs 串流之 `'error'` 要等 fd 關閉後才發,收尾可搶在中間。同一失敗兩處到達,以串流物件為鍵去重(WeakSet),不以「整個實例一次」去重。
- **開檔失敗與寫入失敗之次數語意不同**:開檔失敗(唯讀檔、POSIX 之資料夾占名)很快發 `'error'` 並重開,重開是另一次失敗;斷言「恰一次」只在寫入時才失敗之觸發法(Windows 資料夾占名)成立。要確定性驗去重,直接呼叫 formatter:`write` 與 `end` 是同步發出、開檔是非同步,先後固定。
- **故障注入放進 worker**:`NODE_OPTIONS=--import=<檔>` 對 worker 執行緒亦生效;以 `workerData.workerData.$context.threadStreamVersion` 限定只作用於 thread-stream 之 worker。確定性觸發 transport `'error'`:令 worker 停在無窮迴圈、待處理資料超過緩衝(約 5MB)後 `terminate()`。
- **Windows 之 Git Bash 以 `cmd /c "set X=…&& …"` 傳環境變數會被改寫**(`/c` 變磁碟路徑,離開碼 0、無輸出),改以 node 之 `spawnSync` 帶 `env`。
- **worker 之 `console.error` 與 `postMessage` 是兩條各自送達之路**(worker 之 stdio 由主緒轉送):兩端都印同一件事,緊接著結束時會印兩行或只剩一端。要「恰一次」就只留一個出口(本套件由主緒寫,文字用全域 `console.Console` 接 `Writable` 取得,不必引用 `util`)。這類窗口讀碼看似很窄而誤判為低:以延遲注入逐段加寬後實測次數(就緒延遲情境 400 次中 147 次)。
- **在 `process` 上加模組層監聽器會移動 `MaxListeners` 警告門檻**:全套測試看不出來(單一子程序只建一兩個實例)。加監聽器時,以「同步建立 N 個實例」對改前改後各量一次。
- **使用端之監聽器不可在相依之退出掛勾之間呼叫**:其中 `process.exit()` 會略過尚未執行之掛勾(含其他實例之寫出);先排佇列,由排在最後之 `'exit'` 監聽器發出。
- **跨執行緒讀取端要能單獨驅動**:只靠「真的讓寫檔失敗」驅動時,部分送達、超過保留筆數、讀得晚等分支隨時序與平台而走不到,全套綠而突變存活。由測試代 worker 依契約寫入共享記憶體,即可逐分支確定性驅動。
- **突變刪掉傳給 transport 之路徑選項時,測試子程序會把日誌寫到 repo 根之 `./_logs`**:突變批次結束後查工作樹有無新增,清掉。

## 二之十五、sl1726(2026-12-28)之教訓:外審發現之查證與收尾時點

- **`fs.WriteStream.end(cb)` 之 cb 在 `'finish'`,早於關檔**:關閉失敗其後才以 `'error'`、`'close'` 發出,worker 若已因外層串流完成而結束,該失敗永不回報。收尾要等 `'close'`,且要等全部已建立者(切檔後之舊檔仍在關閉中)。
- **外審說「資料遺失」時,分開驗兩個主張**:切檔時舊檔並無殘餘資料(外層逐筆等內層寫入回呼才送下一筆),成立的只有「關閉錯誤漏報」。替換 `fs.close` 觀察切檔時,Windows 之檔案代碼會立即重用,以代碼對檔名會張冠李戴;改以串流物件為鍵。
- **先查「不讀共享記憶體是否真的漏」再補讀取**:`clear()` 逾時終止之路徑看似漏讀,實測 18 格每格恰通報一次——Node 於 worker 結束前會送完其訊息。補讀反而重複通報。
- **跨執行緒之共享內容,驗撕裂不靠連續對撞**:每毫秒改寫一次時 23 萬次讀取只撞到 27 次,寫不成穩定之測試。以讀取端必經之 `JSON.parse`、`Atomics.wait` 為接點,由測試在該瞬間代寫入端改內容,逐分支皆為確定性。
- **固定大小之緩衝要以最壞字元量**:以「8 次 × 500 字元」估算 64KB 足夠,跳脫字元(每字元 6 位元組)使 6 次即超出;寫入端應量實際位元組數,不靠欄位長度上限推算。
- **對拍出現單一差異時,量兩版各自之輸出分佈**:stderr 之兩種格式(收到回報時由主緒印、結束時補發)在改前即隨時序二擇一,單次相異不代表行為改變;同一案各跑 40 次即可分辨。
- **測「資料夾不存在」要在建立實例之後才刪**:`WSyslog()` 會建立資料夾,測前刪除等於沒測到(既有案因此從未走到該分支)。

## 二之十六、sy1839(2026-12-29)之教訓:統計取寫出之值、監聽者隔離、R9 之殘餘時間依賴

- **「統計與 log 檔一致」要取同一次序列化之值**:另呼叫一次 `toJSON` 雖能得到文字,但有副作用或計數者兩次結果不同。做法是統計先取值,再經 pino 之 `serializers` 把已取得之值交回寫出。交回時以只回傳該值之 `toJSON` 包一層,`JSON.stringify` 之其餘規則(如回傳 `Date` 時不再呼叫其 `toJSON`,寫出 `{}`)才會與原來相同。
- **改用 wsemi `evEmit` 須給 `funError`**:未給時改發 `'error'` 事件,而本庫之 `'error'` 是 `log.error()` 之等級事件,一個監聽者拋錯就會多出一筆假的錯誤紀錄。
- **「完成路徑」仍可能含時間**:R9 於 sl1015 由牆鐘改為「不得經逾時分支」,但逾時分支本身由計時器觸發;`clear()` 內之 `end()` 是同步呼叫,久於 `timeLimit` 時計時器先到期。真正與速度無關的是因果次序:`end()` 是否在 `clear()` 返回前已呼叫、`'close'` 後是否隨即完成。
- **量寫檔效能三個陷阱**:①就緒前同步寫入數 MB 會撞上相依之 10 秒等待;②worker 為 unref,主緒等待時須另有計時器撐住;③`transport.flush(cb)` 回呼時 worker 仍有積壓,隨即 `clear()` 會因 `end()` 至多等 10 秒而掉資料,故停表條件為檔案列數已滿,並核對筆數。`process.threadCpuUsage()` 於本機 Windows 之刻度約 15.6 毫秒,每次量測須遠大於此。

## 三、探測與工具

- 可重用之探測工具(皆在 `./tmp/probe/`,審計後保留供實作驗收;路徑以 `tmp/pkg/<變體>/` 為套件來源):`build.mjs`(rollupFile 建任意 src)、`matrix.mjs`(使用方式 × 變體)、`matrix2.mjs`(使用方式 12 × 結束方式 3 × cwd/fdLog 3)、`exitpaths.mjs`(結束路徑 × 筆數)、`parity.mjs`(src/bundle/dist 功能對照)、`bad-fdlog.mjs`、`folder-gone*.mjs`;驗證腳本在 `./tmp/validate/`(`check-entities.mjs`、`hist-dist-all.mjs`、`rerun-claims.sh`)。
- Grep 工具遵守 `.gitignore`,搜不到 `./tmp/` 內之檔(本 repo 之 `tmp` 被 ignore);要查 tmp 內文件改用 bash grep。
- 本機無 `rg` 執行檔;帳本之盤點指令用 `git grep`(支援 `-P`)。
- 傳路徑給 node 一律 `C:/...`;曾誤用 git-bash 之 `/c/...` 導致 `require` 找不到檔(§11.3)。
- 子代理之盤查結論要逐條核對,**且核對他 repo 時先分清 HEAD 與工作樹**:下游各 repo 常有其主責並行修改(未提交)。本次曾以 Grep 工作樹判定子代理之「四下游非測試碼皆未呼叫 `srLog.clear()`」不屬實,以 `git show HEAD:<path>` 核對後該句於 HEAD 成立,差異來自 w-web-api 主責之並行修改——撤回。對 dist 之結論以 HEAD 與已發布 dist 為準。
- `npm pack --dry-run` 會把未追蹤之 `建議*.md` 納入發布包(主控於發布前移除)。
- **wsemi 1.9.80 起列舉函數之第 2 參數為 opt**(2026-11-26):`w.fsTreeFolder(fd)` 省略第 2 參數由「只列第 1 層」變為「窮舉」,給數字拋 `invalid opt: must be an object`;本庫範例與測試取 log 檔處改為 `{ levelLimit: 1 }`(log 檔直接位於 fdLog 下,兩種寫法在此夾具下結果相同,明示層數以免日後夾具含子資料夾時取錯第 1 項)。重盤時「省略」之意義前後相反,須逐處判斷本意(規則帳本 R22)。
