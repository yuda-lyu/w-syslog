# 累積經驗

本檔為執行工作時特有之累積經驗,留給後續之嘗試、執行與判斷,由agent自行編列、擴充與維護.

較早之章節於 2026-12-30 抽出至下列各檔(只搬移,標題與內容不變),需要時以項次或代號 Grep:

| 檔 | 內容 |
|---|---|
| `experience_20261207.md` | 〈一〉打包與 dist、〈二〉log 寫出與資料夾、〈二之一〉～〈二之十〉:獨立複審、run02～run04(事件改名 `writeError`、首次清理延後)、建置腳本、本輪統計(R23)、改用 wsemi `rd.int`、opt 鍵改經 `getOptReader`(R24)、`fdLog` 訊息不帶路徑、日期鍵改 wsemi 時區函數(R12 規則二) |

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

## 二之十七、fa1926(2026-12-31)之教訓:以物件身分為鍵之替代物、判定次序、對拍輸入

- **以物件身分為鍵存替代物時,同一物件可能同時出現在兩個欄位**:統計把 `event` 之寫出值登記於以該物件為鍵之對照表,同一個 `Error` 又當 `msg` 時就取到同一份替代物,`Error` 之判定因此落空。判定一律先看原值,替代物只用於其後。測試須以同一個實例同時給兩欄;兩欄各建一個實例者測不出。
- **`Object.prototype.toString` 之標籤可由使用端改寫**:包裝物件改以 `String.prototype.valueOf.call(v)` 等內部槽判定,自訂標籤、自訂 `valueOf`、他 realm 者皆準確。
- **pino 對序列化失敗者會重試**:`toJSON` 拋錯或回傳 `BigInt` 時,`JSON.stringify` 失敗後以 safe stringify 再跑一次,故呼叫次數多 1。釘 `toJSON` 次數之測試要把這兩種分開列。
- **新舊對拍之兩份輸入要在同一行產生**:`Error.stack` 含呼叫位置,兩份在不同行產生即逐筆不同(本輪首跑 494 列皆由此而來)。先看差異落在哪一欄,再判是否為行為改變。

## 三、探測與工具

- 可重用之探測工具(皆在 `./tmp/probe/`,審計後保留供實作驗收;路徑以 `tmp/pkg/<變體>/` 為套件來源):`build.mjs`(rollupFile 建任意 src)、`matrix.mjs`(使用方式 × 變體)、`matrix2.mjs`(使用方式 12 × 結束方式 3 × cwd/fdLog 3)、`exitpaths.mjs`(結束路徑 × 筆數)、`parity.mjs`(src/bundle/dist 功能對照)、`bad-fdlog.mjs`、`folder-gone*.mjs`;驗證腳本在 `./tmp/validate/`(`check-entities.mjs`、`hist-dist-all.mjs`、`rerun-claims.sh`)。
- Grep 工具遵守 `.gitignore`,搜不到 `./tmp/` 內之檔(本 repo 之 `tmp` 被 ignore);要查 tmp 內文件改用 bash grep。
- 本機無 `rg` 執行檔;帳本之盤點指令用 `git grep`(支援 `-P`)。
- 傳路徑給 node 一律 `C:/...`;曾誤用 git-bash 之 `/c/...` 導致 `require` 找不到檔(§11.3)。
- 子代理之盤查結論要逐條核對,**且核對他 repo 時先分清 HEAD 與工作樹**:下游各 repo 常有其主責並行修改(未提交)。本次曾以 Grep 工作樹判定子代理之「四下游非測試碼皆未呼叫 `srLog.clear()`」不屬實,以 `git show HEAD:<path>` 核對後該句於 HEAD 成立,差異來自 w-web-api 主責之並行修改——撤回。對 dist 之結論以 HEAD 與已發布 dist 為準。
- `npm pack --dry-run` 會把未追蹤之 `建議*.md` 納入發布包(主控於發布前移除)。
- **wsemi 1.9.80 起列舉函數之第 2 參數為 opt**(2026-11-26):`w.fsTreeFolder(fd)` 省略第 2 參數由「只列第 1 層」變為「窮舉」,給數字拋 `invalid opt: must be an object`;本庫範例與測試取 log 檔處改為 `{ levelLimit: 1 }`(log 檔直接位於 fdLog 下,兩種寫法在此夾具下結果相同,明示層數以免日後夾具含子資料夾時取錯第 1 項)。重盤時「省略」之意義前後相反,須逐處判斷本意(規則帳本 R22)。
