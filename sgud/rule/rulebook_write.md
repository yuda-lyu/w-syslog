# 規則帳本:寫檔、輸入驗證、事件與結束中之告知

本檔為 `rulebook.md` 之分冊(2026-12-26 起,只搬移),總說明與〈分冊索引〉見該檔.內文之「本檔」「上節」「下表」等為拆分前之說法,所引之條號與節依〈分冊索引〉找到所在之檔.

本檔於 2026-12-30 續拆為 `rulebook_write.md`(本檔)、`rulebook_stats.md`、`rulebook_opt.md`(只搬移,標題與內容不變);各條所在之檔見 `rulebook.md` 之索引,或以條號 Grep 本資料夾.

### R8 log 資料夾與寫檔失敗之政策(D-3 (c))

- 規則一:fdLog 於 `WSyslog()` 同步建立並驗證為資料夾(跟隨連結,R14),不成立即同步拋錯;訊息為固定詞彙加系統錯誤碼、不帶路徑(2026-12-02 sl795b 起;原 `w-syslog: can not create fdLog[<fdLog>]` 回顯路徑,違 dspec V20):`w-syslog: can not create fdLog (code ENOTDIR)`(2026-12-07 sl916 起碼取自 wsemi `getDiagBriefErr(<fsCreateFolder 回傳之 error>).errCode`,即其系統錯誤名與 Node 錯誤碼之白名單,白名單外者不附;原為 `error.code` 之格式判定 `^[A-Z][A-Z0-9_]{0,63}$`,較寬),路徑已存在而非資料夾(以 wsemi `fsExists` 判定)者 `… (exists and is not a folder)`,其餘無括號尾註。晚於 1.0.108(wsemi 1.9.128 起 `fsCreateFolder` 對種類不符亦帶 `code: 'ENOTDIR'`):先判「代碼為 `ENOTDIR` 且路徑本身存在」為 `(exists and is not a folder)`,其次才附 `(code X)`;上層為檔案者同為 `ENOTDIR` 而路徑不存在,仍為 `(code ENOTDIR)`,兩種訊息之文字不變。
- 規則二:formatter 切檔前確保資料夾存在;內層 `fs.WriteStream` 之 `'error'` 必有監聽——寫 stderr,並經 thread-stream 之 `{ code: 'EVENT' }` 協定(`thread-stream/README.md`〈Emit events〉)回報主緒;寫入回呼不把內層錯誤轉給外層 Writable(以免外層被 destroy、worker 隨之結束)。
- 規則三:**寫檔失敗不殺宿主**——主緒 transport 為唯一匯流點(formatter 外層 Writable 之錯誤會被 thread-stream worker 升級為主緒 `'error'`,`thread-stream/lib/worker.js:172-183`);主緒對 transport 之 `'error'` 與 formatter 回報事件皆有監聽,轉發為 `ev` 之 **`writeError`** 事件(payload 為 `Error`;eventemitter3 無人監聽時不拋)並寫 stderr;**不得轉發為 `'error'`**(`'error'` 為呼叫 `log.error()` 之等級事件,見 R19);transport 一旦致命出錯即停止再寫入 pino(避免每筆皆報錯)。(run02 曾轉發為 `'error'`,run03 依主控裁示改名;新行為未發布,非破壞性變更。)寫檔失敗之 `Error` 帶 `code`、`syscall`、`path`,**非字串者(含缺漏)一律為 `null`**,於主緒之 `toWriteError` 與 formatter 之 `report` 兩端各以同一定義正規化(晚於 1.0.112,2026-12-29 sy1839):主緒亦須做,因舊版 formatter 之回報與 `relayFail` 讀不出內容之後備未經 formatter 端;兩端不共用函數,因新增 `src` 檔會多產一支 dist(R23 規則七)。
- 規則四(2026-12-28 改):**自呼叫 `clear()` 起,log 方法不寫出、不終止宿主**——以 `cleared` 於 `wrap` 內先擋,不進 pino;首次以 stderr 一列(`MSG_AFTER_CLEAR`)與一次 `writeError` 告知,其後不重複;等級未啟用者(debug、trace)不告知(本就不寫出;README〈Usage〉〈Errors〉與 JSDoc 須寫明此條件,2026-12-29 sy1839);統計照計.主緒監聽不再移除.why:網頁服務停止時,處理中之請求仍可能於 `clear()` 之後寫一筆日誌,原設計(移除監聽使宿主終止)會使停止或重啟服務之行程整個結束;w-web-api、w-web-perm、w-web-sso 皆在此列.測試:`test/unit-clear.test.mjs`「clear 之後」三案.
- 規則五(2026-12-09 sk1209,K16;2026-12-28 sl1726 改收尾):內層串流之失敗**自寫入回呼即回報**,不只靠 `'error'` 事件——fs 串流之 `'error'` 須待 fd 關閉後才發出,行程退出可早於它。兩處經同一個 `reportOnce(s, err)`,**每一內層串流只回報一次**(毀損後尚未重開檔前之後續寫入亦各帶錯誤);重開檔後之再次失敗另行回報。錯誤一律不傳給外層 Writable(規則二)。**收尾(`final`)等全部內層串流 `'close'` 才回呼**(晚於 1.0.111):已建立而尚未 `'close'` 者記於 `opened`(含切檔後結束中之舊檔);開檔、寫入、關閉之失敗皆於 `'close'` 之前發出 `'error'`,早於此回呼者 worker 隨即結束而不再回報(原只等現行檔之 `end` 回呼,其時點為 `'finish'`,早於關檔,故關閉檔案時才得知之失敗無聲)。切檔時舊檔不會有未寫出之資料:外層逐筆等內層寫入回呼才送下一筆(以 4,000 筆約 8 MB 實測)。盤點:`git grep -nE "reportOnce\(|report\(|opened\." -- src/formatter.mjs`(判準,不計註解:`report(` 定義外只在 `reportOnce` 內呼叫 1 處;`reportOnce(` 之呼叫恰 2 處——`'error'` 監聽、`write` 回呼;`opened.add` 與 `opened.delete` 各 1 處,皆緊接唯一之 `fs.createWriteStream(`)。
- 規則六(晚於 1.0.108,wsemi 1.9.128 起):Windows 上 `fdLog` 不存在而任一段以點或空白結尾、或為不含副檔名之保留名(`CON`、`NUL` 等)者,由 `fsCreateFolder` 拒絕,同步拋 `w-syslog: can not create fdLog`(引數無效,無代碼可附,無尾註);已存在之此類資料夾照常使用(以 `isFolder` 為準)。名稱之判定不在本套件另寫一份。
- 站點:`src/WSyslog.mjs`(fdLog 驗證、transport 監聽、wrap、clear)、`src/formatter.mjs`(切檔、內層 error、寫入與結束回呼、回報)。
- 測試:`test/unit-fdLog.test.mjs`(不可建立、資料夾被刪後切檔、資料夾被換成檔案後結束、寫檔失敗事件與存活、無人監聽仍存活)、`test/unit-clear.test.mjs`(clear 後再寫不殺宿主)、`test/unit-exit.test.mjs`(K16 各案,見 R25;關閉檔案時才失敗者以故障 `close-fail` 驅動)、`test/unit-formatterFail.test.mjs`(直接呼叫 formatter:舊檔與現行檔關閉時皆失敗者於外層 `end` 回呼前各回報一次)。

### R12 可在主緒同步驗證之輸入一律於 `WSyslog()` 同步驗證

- 成員:timeZone(2026-12-02 起由 `isTimeZone` 於 `rd.strict` 讀取時驗證,訊息為 R24 之 V19 固定訊息、不帶輸入值;2026-12-07 sl916 起 `isTimeZone` 為 `date2strTZ(0, v) !== ''`〔wsemi 以 `Intl.DateTimeFormat('en-US', { timeZone })` 驗證,與 worker 內 `datems2strTZ` 為同一判準,接受者必建得出日期鍵〕)、fdLog 可建立(R8 規則一)、pino 為 node 版(R5)、formatter 可解析(R4)。
- 理由:無效 timeZone 原於 worker 內 RangeError 而殺宿主。
- 規則二(日期鍵,2026-12-07 sl916,12-05 wsemi 下游盤查 SL1):log 檔名之日期鍵(day 為 `YYYY-MM-DD`、hr 為 `YYYY-MM-DDTHH`)一律由時刻經 wsemi `datems2strTZ(Date.now(), timeZone)`(`opt.timeZone` 為非空字串時)或 `datems2str(Date.now())`(未給,取系統時區)取牆鐘字串後以 `strleft` 取前 10 或 13 碼;wsemi 兩函數由時刻取牆鐘欄位與偏移(指定時區以 Intl、系統時區以內建 Date 本地欄位),**皆不經系統時區解析牆鐘字串**,故檔名與系統時區及其夏令時間無關。理由:改前以 dayjs＋utc、timezone 外掛組鍵,外掛先以 Intl 取目標牆鐘字串再以 `new Date(字串)` 於系統時區解析以求偏移,目標牆鐘落於系統夏令空窗時(實測系統 `America/New_York`、`timeZone: 'Asia/Taipei'`,台北 2026-03-08 02:00~02:59:59.999 為系統 02:xx 之空窗)被往後推一小時,檔名由 `T02` 變 `T03`;其餘時刻(含秋季重複小時)改前改後相同。`timeZone` 無效而得空字串者(formatter 被直接以無效值呼叫,主緒已於 `WSyslog()` 驗證故不可達)拋 `w-syslog formatter: invalid timeZone`(不帶輸入值),不得以空鍵建出 `.log`。盤點:`git grep -n "dayjs" -- src`(判準:0 筆);`git grep -nE "datems2strTZ\(|datems2str\(" -- src`(判準:`src/formatter.mjs` 之 `getTimeKey` 各 1 處);`git grep -nE "new Date\(|Date\.now\(" -- src/formatter.mjs`(判準:`Date.now()` 1 處〔`getTimeKey`〕,`new Date(` 0 處)。
- 測試:`test/unit-lifecycle.test.mjs`「R12、R24: timeZone 無效時 WSyslog() 同步拋錯」、`test/unit-fdLog.test.mjs`「fdLog 不可建立同步拋」、`test/unit-opt.test.mjs`(timeZone 各種無效值)、`test/unit-timeZone.test.mjs`(真實時間之 2 案)、`test/unit-timeZoneDst.test.mjs`(規則二:子程序以 `env.TZ` 指定系統時區並斷言偏移與空窗已生效,`test/fixtures/dst-key.mjs` 於假時鐘下以 formatter 建檔;春季空窗、秋季重複小時、timeZone 與系統時區相同、未給、系統無夏令而 timeZone 有夏令、含半小時夏令之格網〔系統 6 種 × timeZone 7 種 × day/hr × 隨機、轉換點前後與系統空窗之牆鐘,標準答案取 Intl `toLocaleString('sv-SE')`〕、無效 timeZone 拋錯、`isTimeZone` 接受者必建得出鍵)。驗證(2026-12-07 sl916):以鏡像根(改前之 `src`,經 `quiet-run --cwd` 於鏡像根執行)跑同檔 10 案 4 紅 6 綠:紅者為春季空窗之 hr 案(台北 02:00~02:59:59.999 之檔名得 `T03`)、Pacific/Apia 整日被跳過案(系統跳過之 2011-12-30 於 day、hr 之檔名皆被推成 2011-12-31)、格網案(依序首個系統時區 America/New_York 即 646 案中 9 案與 timeZone 之牆鐘不符而中止)、無效 timeZone 直呼 formatter 之訊息案(改前拋 `Invalid time zone specified: …`);綠者為 day 模式之空窗案、秋季重複小時、與系統時區相同、未給、系統無夏令、`isTimeZone` 接受者案(改前改後相同,屬回歸防線)。新舊對拍(2026-12-07 sl916,假時鐘下兩批寫入相隔 90 分鐘、雜湊整個輸出樹〔檔名＋每檔內容 sha256〕):系統時區 4 種(America/New_York、Asia/Taipei、Australia/Lord_Howe、Pacific/Apia)× `timeZone` 5 種(未給、Asia/Taipei、UTC、America/New_York、Australia/Lord_Howe)× day/hr × 隨機與各轉換點前後之時刻,900 案:882 案新舊輸出樹全同、18 案不同,18 案皆為改前與標準答案不符(新碼 0 案不符);工具以「多寫一檔」「少寫一檔」「改一個數字」三種變異驗過,各判該案不同。主控 mutcheck(21 項變異,涵蓋本輪改動行):首跑 17 殺 4 存,補 `unit-stats` 一案(K14 特徵測試)後重跑 19 殺,餘 2 項為 `isTimeZone` 之探測時刻 `0`→`1`／`-1`(等價:時區有效與否與探測時刻無關)。

### R14 資料夾存在性判定一律跟隨連結

- 規則:主緒之 fdLog 驗證與 cleanLogs 皆經 `isFolder`,其為 wsemi `fsIsFolder(fd, { followLink: true })`(2026-12-15 起;原自寫 `fs.statSync(fd).isDirectory()`,行為相同)。不得省略 `followLink`:預設只認實體資料夾,junction/symlink 回 false,會使 cleanLogs 永遠略過。
- 盤點:`git grep --untracked -nE "fsIsFolder\(|statSync" -- src`(判準:只有 `isFolder` 內之 `fsIsFolder(fd, { followLink: true })` 1 筆)
- 刻意不套:cleanLogs 之刪檔維持 `fs.unlinkSync`,不用 wsemi `fsDeleteFileSafe`——其遇占用時之重試為同步等待(預設合計約 300 毫秒／檔),會阻塞宿主主緒;被占用者留待下次清理即可。
- 測試:`test/unit-fdLog.test.mjs`「fdLog 為連結:可寫且 numKeep 生效」。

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
- 規則二(監聽者之隔離,晚於 1.0.112,2026-12-29 sy1839,第 1789 項):監聽者屬使用端之碼,**派發一律經 `emitEv`**(實例層,內為 wsemi `evEmit`),不得直接 `ev.emit`:一個監聽者拋錯,或其回傳之 Promise 被拒時,同一事件之其餘監聽者照常收到,不外拋、不成為未處理之拒絕,不影響其後之寫入。須給 `funError`:未給時 `evEmit` 改發 `'error'` 事件,違反本規則(`'error'` 只代表呼叫 `log.error()`)。`funError` 每實例只於 stderr 告知一次(`MSG_LISTENER_FAIL` 加 wsemi `getDiagBriefErr` 之摘要,不含錯誤文字),以免每筆皆拋錯者洗版。派發之順序不變(統計 → 監聽者 → pino)。前提為使用端未覆寫 `log.emit`(K18)。代價:主緒每次 `info` 呼叫多約 0.2～0.7 微秒(把寫入換成計數之單獨量測;寫 10 萬筆至檔案之總耗時無可測之差)。
- 盤點:`git grep --untracked -nE "ev\.emit\(|evEmit\(|emitEv\(" -- src`(判準:`ev.emit(` 0 筆;`evEmit(` 1 筆,在 `emitEv` 內;`emitEv(` 恰 3 站點——`wrap` 之 `emitEv(level, { args })`、cleanCore 之 `emitEv('delete', …)`、`emitWriteError` 之 `emitEv('writeError', err)`);`git grep -nE "emit\('error'|emitEv\('error'" -- src`(判準:0 筆)。
- 文件站點:`src/WSyslog.mjs` 之 JSDoc `@returns`、`README.md`〈Errors〉,須與上列全集一致。
- 測試:`test/unit-fdLog.test.mjs`「寫檔失敗轉發為 writeError」「寫檔失敗不觸發 'error'、各等級方法只觸發同名事件」;規則二 `test/unit-listener.test.mjs`(4 案,子程序內六等級、`'delete'`、`writeError` 各掛三個監聽者:同步拋錯、回傳被拒之 Promise、正常)。

### R22 範例與測試以 wsemi 列舉 log 資料夾時須明示層數(wsemi 1.9.80 起)

- 規則:wsemi 1.9.80 起 `fsTreeFolder` 等列舉函數之第 2 參數為 opt 物件,**未給 `opt.levelLimit` 即窮舉全部層級**(舊版省略為只列第 1 層),給數字拋 `invalid opt: must be an object`。本庫 log 檔由 formatter 以 `path.join(fdLog, '<timeKey>.log')` 直接置於 fdLog 下、無子資料夾,範例與測試取 log 檔時一律寫 `{ levelLimit: 1 }`(保持只列第 1 層之語意),不給第 2 參數、不給數字。
- 本庫 `src/` 之執行碼不呼叫 wsemi 之列舉函數(0 處),只有 JSDoc 範例、README、根目錄範例與測試。
- 盤點:`git grep -nE "\b(fsTreeFolder|fsTreeFolderWithHash|fsGetFilesInFolder|fsGetFilesWithHashInFolder|fsGetFoldersInFolder)(Core)?\s*\(" -- . ':!dist' ':!docs'`(判準:每處第 2 參數皆為 `{ levelLimit: 1 }`)。
- 站點全集(2026-11-26,`src/WSyslog.mjs` 行號 2026-12-07 sl916b 重核):`src/WSyslog.mjs:249`(JSDoc 範例)、`README.md:38`、`g.mjs:20`、`test/unit-basic.test.mjs:24`、`test/unit-clear.test.mjs:80`,皆已套。
- 測試:`test/unit-basic.test.mjs`、`test/unit-clear.test.mjs`(列舉後以第 1 項為 log 檔讀回內容並逐行比對)。

### R25 行程結束中未能確認寫出完成或有未送達之寫檔失敗者,須就地同步告知(2026-12-09 sk1209,第 1029 項,K15、K16)

- 理由:`'exit'` 掛勾內事件迴圈不再執行——相依 thread-stream 放棄時之 `'error'`(`setImmediate` 發出)與 worker 之 `postMessage`、`console.error` 永不送達;pino 於該掛勾內同步呼叫 transport 之 `flushSync()` 與 `end()`。原結果:資料遺失而離開碼 0、stderr 空、無 `writeError`。
- 規則一(何謂結束中):模組層只掛一次 `process.prependListener('exit', …)` 記 `exiting`(先於 pino 之退出掛勾)。非結束中者下列各點皆不動作(`clear()` 路徑由 R8、R11 之出口通報)。唯一另讀未公開屬性 `process._exiting` 之處是建立當下之 `bornExiting`:首個實例即建立於 `'exit'` 掛勾內時上述監聽器不及執行,公開介面無從得知;該屬性不存在時退回只看 `exiting`。
- 規則二(取得放棄之訊號):只包**本實例**之 `transport.flushSync` 與 `transport.end`(相依之原函數照呼叫,回傳值與拋錯不變;不改相依原始碼與原型)。結束中而 `end()` 後 `writableErrored` 非空、或 `flushSync()` 拋錯,即為未能確認寫出完成;已由 `'error'` 通報者(`dead`)不另印。另:結束中而 transport 已 `writableEnded`,或實例建立於結束中(`bornExiting`),仍呼叫會寫出之等級方法者(`log.isLevelEnabled`),該筆不會寫出,同此處理。
- 規則三(訊息):固定詞彙 `MSG_EXIT_LOSS`,以 `fs.writeSync(2, …)` 同步寫出,每實例至多一行,不含日誌內容、路徑與相依之錯誤文字,不改離開碼;資料完整時不得出現。文字:`w-syslog: process is exiting before all logs were confirmed written, some logs may be lost; await log.clear() before the process ends`。
- 規則四(寫檔失敗之同步補發):formatter 除 `postMessage` 外,另把失敗次數與最近 8 次(`FAIL_KEEP`)之 `{ i, message, code, syscall, path }`(`i` 為第幾次;各字串至多 500 字元)寫入主緒給之 64KB `SharedArrayBuffer`(options `sabFail`;格式為跨版契約,R6 只增不改;**先寫內容後加次數,且先於 `postMessage`**)。結束中之 `end()`／`flushSync()` 後,主緒對 `i` 大於已收到回報數者**逐次**以與 R8 同一出口(`emitWriteError`)發 `writeError` 並同步寫一行 `w-syslog formatter error: <message>`;超出所留次數者另寫一行 `w-syslog: <n> earlier formatter errors not shown`;已收到者不重複。
  - 寫入端(2026-12-28 sl1726,晚於 1.0.111):`code`、`syscall`、`path` 非字串者記為 `null`(任意值未必能以 JSON 或 `postMessage` 傳遞);序列化後容不下者捨最舊之紀錄,單次即容不下者不記入(次數不加,由 formatter 自行寫 stderr;先判該次再更動紀錄,先前已記入者保留,晚於 1.0.113,2026-12-31 fa1926;由 `WSyslog` 進入者容量固定而不會發生),**內容恆為完整之 JSON**;改寫內容期間位元組數(`Int32[1]`)為 0,寫完才填回,最後加次數。
  - 讀取端(同上):相依放棄等待後 worker 可能仍在改寫。`readFail` 於讀出前後核對次數與位元組數不變且末筆之 `i` 等於次數才採用,否則重讀,至多 5 次、每次於改寫中時至多等 20 毫秒;仍讀不出者通報一次而無詳情。`nFailRecv` 只計帶 `text` 之回報(即已記入共享記憶體者),使其與共享記憶體之次數可比。
- 規則五(同一次失敗之 stderr 只有一個出口):於 thread-stream 之 worker 內且已記入共享記憶體者,formatter 不自行寫 stderr,回報事件附 `text`(即 `console.error('w-syslog formatter error:', err)` 所印全文),由主緒收到時寫出;其餘(未給 `sabFail` 之舊版主緒、容不下而未記入、直接呼叫 formatter)由 formatter 自行 `console.error`;未帶 `text` 之回報(舊版 formatter)主緒不寫。理由:worker 之 `console.error` 經主緒轉送,與 `postMessage` 各自送達,兩端皆印時緊接結束者同一失敗印兩行(改前實測:就緒延遲情境 400 次中 147 次)。
- 規則六(補發之 `writeError` 排在各實例寫出之後):監聽器屬使用端之碼,可能呼叫 `process.exit()`;故先排入模組層佇列,由排在各 pino 退出掛勾之後的 `relayTail` 發出(`keepRelayLast()` 於建立後與 transport `'ready'` 後各一次,因 pino 於就緒時改掛退出掛勾);`relayTail` 已執行過者直接發。
- 規則七(宿主之監聽器上限門檻不變):模組於 `'exit'` 共掛 2 個監聽器,首次掛時 `process.setMaxListeners(getMaxListeners() + 2)`(上限 0 即不設限者不動)。未同額調高時,同步建立 9 個實例即出現 `MaxListenersExceededWarning`(改前 11 個)。增減模組層之 `'exit'` 監聽器時同步改此量。
- 刻意不做:①結束路徑之放棄不另發 `writeError`(需求只要 stderr;事件監聽器於結束中只能做同步工作);②不保證完整落盤(10 秒上限屬相依);③寫檔失敗走 R8 之出口,不另印 `MSG_EXIT_LOSS`(同一次失敗不重複通報);④`clear()` 之結束路徑(正常完成、逾時終止、worker 已亡)不讀共享記憶體:Node 於 worker 結束前送完其訊息,未送達之回報於主緒續行時仍會送達,隨即結束行程者由上列之結束時補發涵蓋(2026-12-28 sl1726 以 3 種結束路徑 × 就緒前後 × 其後 3 種走法共 18 格實測,每格恰通報一次),另讀反而重複。
- 盤點:`git grep --untracked -nE "prependListener|MSG_EXIT_LOSS|noticeLoss\(\)|sabFail" -- src`(判準,不計註解:`prependListener` 1 處;`MSG_EXIT_LOSS` 定義與 `noticeLoss` 內使用各 1;`noticeLoss()` 呼叫 2 處〔`checkExit`、`wrap`〕;`sabFail` 兩檔名稱一致);`git grep -nE "process\._exiting|process\.on\('exit'|prependListener\('exit'|setMaxListeners" -- src`(判準,不計註解:`_exiting` 只在 `bornExiting` 1 處;`'exit'` 監聽器恰 2 處〔`markExit`、`keepRelayLast`〕;`setMaxListeners` 1 處,其增量等於前項處數)。跨檔常數 `FAIL_SAB_HEAD` 兩檔同值(8)。`git grep -nE "JSON\.(parse|stringify)|Atomics\." -- src`(判準,不計註解:共享記憶體之內容只在 `recordFail` 寫、`readFail` 讀;另 `relayFail` 讀次數 1 處)。
- 測試:`test/unit-formatterFail.test.mjs`(8 案,直接呼叫 formatter 並替換 `fs`:寫入端各點與收尾)、`test/unit-exit.test.mjs`(41 案,2026-12-28 sl1726 增讀取端 5 案〔`sab-read-` 起首,以 `JSON.parse`、`Atomics.wait` 為接點代 worker 改寫〕、未記入者不抵銷 1 案、關閉時失敗 2 案、`clear()` 逾時 2 案;其前 31 案:放棄之三條退出路徑與 `flushSync` 逾時各印恰一行;`clear()` 路徑不印;資料完整之結束 stderr 為空〔含就緒後仍寫得出之遲到紀錄〕;監聽器上限門檻〔含宿主上限 1 與 0〕;已由 `writeError` 通報者不另印;結束中之遲到紀錄與建立於 `'exit'` 內之實例;補發之監聽器 `process.exit()` 不波及他實例、亦不略過排在本實例後之退出掛勾;多次失敗逐次(序號連續)與逾 8 次;部分已送達者只補發未送達者;未保留詳情僅 1 次亦記次數;補發者已執行後讀到者就地發;寫檔失敗後緊接 `clear()`／自然退出之通報與不重複;stderr 單一出口;任一端舊版之回報;重開檔後再通報;開檔失敗而無寫入亦回報;直接呼叫 formatter 之去重、結束回呼前已回報與共享記憶體內容)。主緒端之結束補發以「測試代 formatter 依跨版契約寫入共享記憶體」確定性驅動(`sab-` 起首之情境),不依賴寫檔失敗之時序與平台。打包版另由 `test/unit-bundle.test.mjs` 之 K15、K16 二案驗。故障注入 `test/fixtures/preload-ts-worker.mjs`(只作用於 thread-stream 之 worker;`WSL_TEST_FAULT`:`slow-write`、`slow-start`、`close-fail`、`block-on-message`);子程序腳本之退出訊息字面釘於 `test/tools/kit.mjs` 之 `msgExitLoss`。
- 平台:log 檔名被資料夾占用時 Windows 為開檔成功、寫入 EISDIR(次數確定,斷言恰一次);POSIX 開檔即失敗(建立時之開檔與其後之重開可能各失敗一次,斷言至少一次且與 stderr 一一對應)。POSIX 之路徑本輪未實跑(CI 為 ubuntu)。
