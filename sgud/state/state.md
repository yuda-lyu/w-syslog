# 狀態(現況)

本檔記當前已開發功能之最新狀態:各功能做到哪裡、對應之規則帳本條目與測試檔、已知缺口與待辦、最近一次驗證或發布之版本.只記現況,不寫過程(過程見 `sgud/exp/experience.md`).更新:2026-12-09(sl1209).

- 套件:`w-syslog`(基於 pino 之 Node.js 日誌輸出器,依日或時分檔儲存);`package.json` 版本 1.0.95(本輪未改版、未發布);相依 `wsemi` `^1.9.109`(已裝 1.9.109,與 `npm view wsemi version` 同)、`pino` `^10.4.0`(已裝 10.4.0,其 `thread-stream` 4.2.0)。`package.json` 本就未列 `dayjs`(舊碼之 dayjs 為 wsemi 之相依),`src/` 已無 dayjs 引用。`dist/` 與 `docs/` 由發布列重建,本輪未動。
- 發布與建置腳本:`toolg/` 依 dspec〈自有套件之發布與建置腳本〉標準寫法——`addVersion.mjs`、`modifyReadme.mjs`、`cleanFolder.mjs`(`cleanFolder('dist')`、`cleanFolder('docs')`)、`gDistRollup.mjs`(`'./src'`、`'./dist'`,選項寫於本檔)。無 `distRollupOpt.mjs`;`script.txt` 由使用者維護。

## 功能與規則對照

| 功能 | 規則帳本 | 測試檔 | 狀態 |
|---|---|---|---|
| 各使用方式載入並寫出(U1~U9) | R1~R5、R7、R16 | `test/unit-bundle.test.mjs`、`test/unit-basic.test.mjs` | 已套 |
| formatter 解析(含被下游打包;上一層 `package.json` 以 wsemi `fsReadJson` 判定是否為本套件) | R4、R13 | `test/unit-resolveFormatter.test.mjs`(7 案)、`test/unit-pathchars.test.mjs` | 已套 |
| 建置產物(dist 三支 umd、external) | R5、R7 | `test/unit-bundle.test.mjs` 之「建置(R5)」「建置(R7)」(副本並指定 cwd 執行 `toolg/gDistRollup.mjs`) | 已套 |
| log 資料夾與寫檔失敗政策、`writeError` 事件 | R8、R12、R14、R15、R17、R19 | `test/unit-fdLog.test.mjs` | 已套 |
| `clear()` 與行程結束之生命週期 | R9、R10、R11、R12 | `test/unit-lifecycle.test.mjs`、`test/unit-clear.test.mjs` | 已套 |
| 自動清理(首次延後、clear 即停)、numKeep | R20 | `test/unit-cleanLogs.test.mjs` | 已套 |
| timeZone 檔名(真實時間) | R12 | `test/unit-timeZone.test.mjs` | 已套 |
| 日期鍵(log 檔名之日期與小時)與系統時區及其夏令時間無關:由 wsemi `datems2strTZ`／`datems2str`(指定時區用 Intl、系統時區用內建 Date 本地欄位)取牆鐘,不經系統時區解析牆鐘字串;時區無效時拋錯、不建 `.log` 空鍵 | R12 規則二 | `test/unit-timeZoneDst.test.mjs`(10 案,子程序以 `env.TZ` 指定系統時區並於假時鐘下以 formatter 建檔;`test/fixtures/dst-key.mjs`) | 已套(2026-12-07 sl916,第 916 項,承 wsemi 下游盤查 SL1:系統時區有夏令時間而 `opt.timeZone` 相異時,春季空窗那一小時之檔名偏 1 小時,已修;SL2~SL8 為改用 wsemi 函數,除 SL4 之錯誤碼白名單變嚴外行為保持,見規則帳本 R12 規則二、R24 與 §五) |
| 文件規則(clear 後呼叫之兩時段) | R21 | 無專屬測試 | 已套 |
| 範例與測試以 wsemi 列舉 log 資料夾須明示層數(wsemi 1.9.80 起) | R22 | `test/unit-basic.test.mjs`、`test/unit-clear.test.mjs` | 已套(5 處皆 `{ levelLimit: 1 }`;`src/` 執行碼 0 處) |
| 本輪統計 `getStats()`、`resetStats()`(各級計數、依 event 計數、最近之 fatal/error 紀錄;`opt.statsKeep`、`opt.statsIgnoreEvents`;msg 與 event 遮憑證與截斷) | R23 | `test/unit-stats.test.mjs` | 已套(2026-11-30 sw740,使用端提議 Gitea #244;純新增;2026-12-01 sl789:`statsKeep` 改 `rd.int`;2026-12-07 sl916:29 案,補 Error 值引數之特徵測試〔K14〕;2026-12-07 sl916b:K14 改為 Error 值之 `msg` 寫出與統計皆為其 `message` 字串〔寫出經 pino `serializers.msg`〕,案數不變,`forms` 32 種) |
| opt 之各鍵經 wsemi `getOptReader` 讀取(2026-12-02 sl795,第 795 項):`fdLog`、`timeZone`、`numKeep` 為嚴格鍵(給了而無效即同步拋 V19 固定訊息、先於任何寫入;opt 非一般物件亦拒);`interval`、`clear` 之 `timeLimit` 依 K3(改用預設,debug 警告);繼承之鍵不讀 | R24(取代 R23 規則六「既有四鍵讀法不動」) | `test/unit-opt.test.mjs`(14 案)、`test/unit-lifecycle.test.mjs`(R12 案)、`test/unit-stats.test.mjs`(V4 案) | 已套(行為改變見規則帳本 §五與 README〈Breaking changes〉;有效輸入不變);2026-12-02 sl795b(主控裁定乙):`fdLog` 不可建立之訊息改為固定詞彙加系統錯誤碼、不帶路徑(`test/unit-fdLog.test.mjs` 2 案) |

## 測試

- `npm test`(`mocha --parallel "test/*.test.mjs" --timeout 180000`):2026-12-07 sl916 改後 114 案,sl916b 案數不變(`unit-stats` 之 K14 案改為斷言寫出與統計一致、`forms` 加 2 種)(sl916 新增 `unit-timeZoneDst` 10 案、`unit-resolveFormatter` 1 案〔上一層 `package.json` 之 15 種無法判定變體〕、`unit-stats` 1 案〔mutcheck 補:值為 Error 物件之引數之特徵測試,K14〕、`unit-fdLog` 1 案〔外審後補:於同步區間替換 `fs.mkdirSync` 注入 10 種錯誤碼,確定性驗 SL4 白名單兩向,不隨平台〕;`unit-fdLog` 原固定訊息案依 `getDiagBriefErr` 判定附碼與否〔白名單內附、外不附,兩種平台皆可〕並加一項 `writeError` 訊息斷言;`unit-timeZoneDst` 末案容忍初始化與寫入跨整點)。2026-12-02 sl795b 時為 101 案(sl795 新增 `unit-opt` 14 案,`unit-lifecycle` 之 R12 案、`unit-stats` 之 V4 案改寫;sl795b 於 `unit-fdLog` 新增 2 案)。
- 最近一次驗證:2026-12-09 sl1209(本機 Windows、Node 24.22.1;第 1027 項,只改 `test/unit-lifecycle.test.mjs`、`test/unit-clear.test.mjs`、`test/unit-fdLog.test.mjs`,`src/` 未動,案數不變):R10 之筆數判準比照 R9(相依之 `end()` 放棄時 pending,見帳本 R10、K15);外審後之定稿三檔 `--parallel` 連跑 3 次皆 22/22(0 pending);修前紅/修後(延遲注入之鏡像根):過載情境舊 R10 紅(8699/20000)、新 R10 pending,worker 啟動慢 3 秒情境舊 R8 紅、新 3/3 綠,子程序慢 21 秒情境舊 `unit-clear` 紅、新綠;變異 6 項(拿掉 `transport.unref()`、formatter 丟尾段、`transport.end` 變空函數、拿掉 formatter 錯誤之 `writeError` 轉發、clear 不呼叫 `end()`、clear 完成後不清逾時計時器)全轉紅,另「拿掉 transport 之 `'error'` 監聽」存活(R11 兩案之既有缺口);併行負載下定稿 R10 22 次:21 通過、1 pending、0 紅(該 pending 之一批,背景子程序 112 次有 7 次筆數不足,即負載下自然重現)。全套未跑(由主控於凍結碼上跑)。
- 2026-12-08 之驗證:sl1015(本機 Windows;只改 `test/unit-lifecycle.test.mjs` R9 之判準,`src/` 未動):R9 由牆鐘 10 秒門檻改為完成路徑(未經逾時分支、宿主存活、clear 已 resolve;相依 thread-stream 之 `end()` 已放棄時 pending、否則筆數必完整,見帳本 R9);現行碼 R9 2/2(1514、1968 ms);鏡像根兩種卡住之變異(clear 改等 `flush(cb)`、改等 `ready`)皆轉紅;重現負載 3 輪皆 2 pending、0 紅;鏡像根(現行碼)之 `unit-lifecycle` 全檔 3 輪 6/6.全套由主控發布流程(`suiteAndPublish`)跑,結果記於 opensrcOper 任務 `20261208170815`.未做:外審(單輪,任務書未要求)、另一種配置之全套重跑.
- 前一次驗證:2026-12-07 sl916b(本機 Windows、wsemi 1.9.104;K14 改寫出一致、README 去識別):`npm test` 全套 4 輪:3 輪 114/114、0 略過,1 輪 113/114(`unit-lifecycle` R9「READY 前同步寫入約 5.9MB 後 clear」計時 10471 ms 逾 10 秒上限,負載偶發,與 sl916 首跑同形;該案單跑 3/3〔5226、5043、3962 ms〕,上限不放寬);修前紅:起點快照之 `src` 跑新版 `unit-stats` 27 綠 2 紅(寫出之 `msg` 為物件 `{}`),現行碼 29/29;L3(WSyslog 層輸出樹對拍,60 個呼叫形式):45 個非 Error 形式逐位相同、15 個 Error 形式僅 `msg` 欄位依預期改變,改前跑兩次校準差異 0,工具以三種變異驗過;mutcheck(`--test-timeout 60000 --bail`,現行 `src` 相對 HEAD 全部改動行)`killed 25/27 survived 2 timeout 0 invalid 0 base-reds 0 time 26m05s crash-only 0 lingered 0`(2 存為 `isTimeZone` 之 `0`→`1`／`-1`,等價,同 sl916;sl916b 改動行 8 項全殺);eslint(`src/WSyslog.mjs`、`g.mjs`、`test/unit-stats.test.mjs`、`test/unit-fdLog.test.mjs`)0 項;自有套件濫用掃描 必修 0、待判讀 0;`private-guard` CLEAN;原作者主機名稱於工作樹與發布包(`npm pack` 解開)Grep 0 處。未做:另一種配置(發布包解開目錄)之全套重跑;`dist/`、`docs/` 之重建(發布列處理;`docs/` 現僅就主機名稱 token 取代)。
- 再前一次驗證:2026-12-07 sl916(本機 Windows、wsemi 1.9.104):全套 114 案全數通過、0 略過(`npm test` 平行,連跑 2 次皆 114/114;另有首跑 1 次 `unit-lifecycle` R9 之 clear 計時於負載下 10379 ms 逾 10 秒上限而紅,該檔單跑 3/3、全套再跑 2/2 皆綠,與本輪改動無關之計時偶發);修前紅:鏡像根放改前 `src`,`unit-timeZoneDst`(10)、`unit-resolveFormatter`(7)、`unit-fdLog`(11)共 28 案 23 綠 5 紅(紅者:春季空窗 hr、Pacific/Apia 跳日、格網、無效 `timeZone` 直呼 formatter 之訊息、SL4 注入錯誤碼案),同組於現行碼 28/28;SL4 注入錯誤碼案另以變異驗過(改前碼、舊式 `error.code` 加格式檢查、永不附碼、只擋 `UNKNOWN` 四者皆轉紅);外審(`go-deepseek`,deepseek-v4.1-flash,10 條):屬實 7、部分屬實 2、誤報 1〔快照早於 state 更新〕,已據以補上述測試並修文件;既有之主機名與他專案名未動;eslint(改動之 8 檔)0 項;自有套件濫用掃描 必修 0、待判讀 0;`private-guard` CLEAN;L3:日期鍵 16,170 案新舊對拍(改前 147 案與標準答案不符且皆落於系統空窗或跳日,改後 0 案)、輸出樹(檔名＋每檔內容 sha256)900 案 882 案新舊全同、18 案不同皆為改前之缺陷(新碼 0 案不符)、工具以三種變異驗過;SL6 之 499 輸入判定 0 差異;SL4 白名單 160 → 68(92 不再附碼、0 新增);mutcheck(主控工具)21 項:首跑 17 殺 4 存,補 `unit-stats` 1 案(K14 特徵測試)後重跑 19 殺、2 存(`date2strTZ(0, …)` 之 `0`→`1`／`-1`,等價:41 名稱 × 3 時刻判定差異 0)。未做:另一種配置(發布包解開目錄)之全套重跑;`dist/` 未重建(發布列處理)。
- 更早之驗證:2026-12-02 sl795b(本機 Windows、wsemi 1.9.93):全套 101 案全數通過、0 略過(單次);新增 2 案(fdLog 不可建立之固定訊息)於修前碼(鏡像根)2/2 紅;`msgCreateFail` 之變異 6 項,5 項轉紅、1 項(錯誤碼格式守門之防禦性分支)等價(Node 之 134 個 errno 名稱皆符合格式)。sl795 之驗證:全套 99 案全數通過;`unit-opt` 另連跑 5 次皆 14/14;eslint(改動之 4 檔)0 項;自有套件濫用掃描 必修 0、待判讀 0。新案以鏡像根(HEAD 之 `src`)跑 14 紅 2 綠(2 綠為有效輸入不變之案);變異 17 項(鏡像副本逐項改壞 `src/WSyslog.mjs` 後跑 `--grep R24` 之 3 檔)16 項轉紅、M7(`numKeep` 不經 `cint`)存活為等價(196,366 個有效數字字串、1,570,928 次比較差異 0);L3 新舊對拍 58 案有效輸入差異 0(工具以三種變異驗過)。未做:另一種配置(發布包解開目錄)之全套重跑——依本輪任務書全套只跑一次。

## 已知缺口與待辦

- 已知限制 K1~K16 見規則帳本 §四(K1~K14 文件化、不修;K11~K14 屬 R23;K15、K16 待裁示)。K14 已解決(2026-12-07 sl916b,主控裁定改):log 方法之第 2 引數或 `msg` 值為 `Error` 物件時,寫出與統計之 `msg` 皆為其 `message` 字串(`message` 非字串或讀取拋錯為 `''`);殘留:跨 realm 之 `Error`(非 `instanceof Error`)維持寫出 `{}`、統計 `''`。
- READY 前同步寫入數 MB 後 clear,於機器過載時遺失資料(2026-12-08 sl1015 負載實測 389～1328／14000 筆):相依 thread-stream 之 `end()` 等 worker 至多 10 秒即 destroy(stderr `end() took too long (10s)`),w-syslog 之收尾路徑正常;屬相依之上限,文件化、不修(R9 測試於此情形 pending).不呼叫 clear 而自然退出者受同一上限,且不印任何訊息(K15;R10 測試於此情形 pending).
- R23 之 dead(transport 致命出錯)後仍計數,以「統計先於 `ev.emit` 與 dead 判斷」之順序案間接證明,未能以真實 transport 致命出錯直接重現。
- 2026-12-02 sl795 之兩項待裁示已由主控裁定(sl795b):①`fdLog` 不可建立之訊息改為固定詞彙加系統錯誤碼、不帶路徑(已改,R24 規則五);②`interval` 維持一般鍵(K3,無效改用 `'day'`、debug 警告;分檔粒度只影響檔案切分、不改變紀錄內容)。
- 無未完成之規則。待裁示(皆須改 `src/`):K15(自然退出路徑之資料遺失是否補 stderr 註記)、K16(寫檔失敗後緊接著 `clear()` 或退出時,失敗不可觀察)。
- 測試缺口(待辦):R11 兩案對「拿掉 transport 之 `'error'` 監聽」之改壞不一定轉紅(READY 後案恆綠、READY 前案約半數轉紅;帳本 R11)。
