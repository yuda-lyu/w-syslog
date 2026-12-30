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
- 修訂:2026-12-28 sl1726(外審 12 條發現之修正輪):R8 規則五(收尾等全部內層串流 `'close'`)、R9 規則二(`clear()` 先建立 Promise 再讀 opt)、R20 規則二(進行中之自動清理亦停)、R24 規則二(`opt.debug`、`opt.funLog` 最後讀)、R25 規則四(共享記憶體之寫入端與讀取端)修訂,R23 規則三載明 `Error` 為第 1 引數者之取法;新增 `test/unit-formatterFail.test.mjs`;`src/WSyslog.mjs`、`src/formatter.mjs` 位移,§三行號逐列重核。
- 修訂:2026-12-29 sy1839(外審發現之修正輪,併第 1789、971 項):R19 新增規則二(派發一律經 `emitEv`,監聽者互相隔離)、R23 規則三補物件值取其寫出之值、R8 規則三補主緒端之欄位正規化、R24 補警告每行程每鍵一次、R9 之測試判準改為兩個可觀察之條件;新增 K17,K11、K12、K16 補述;新增 `test/unit-listener.test.mjs`;`src/WSyslog.mjs` 位移,§三行號逐列重核。
- 修訂:2026-12-29 主控驗收 sy1839:R23 規則三之4(`msg` 無法以 JSON 表示者寫出 `''`);`src/WSyslog.mjs` 之 `serializeMsg` 增 13 列,本檔所載其後之行號一律 +13(未逐列改寫).
- 修訂:2026-12-31 fa1926(外審發現之修正輪):R23 規則三補 `Error` 先以原值判定、包裝物件依內部槽判定、`toJSON` 只呼叫一次之範圍,規則三之4 增函數;R25 規則四補「單次容不下者不動先前已記入者」;R19 規則二補前提,新增 K18;`src/WSyslog.mjs` 位移:本檔所載行號除上列 +13 外,位於 `WSyslog` 函數內者再 +23,R23 之各工具函數改以函數名查找(未逐列改寫).
- 盤點指令一律用 `git grep`(本機無 `rg` 執行檔);站點狀態:**已套 / 未套 / 刻意不套**(附理由)。
- 類別:**本套件在每一種使用方式下都能載入並正確寫出 log**(ESM 匯入 src、CJS `require` main、ESM 以套件名匯入、被下游以 w-package-tools rollupFile 打包),含 transport 目標檔解析、log 資料夾、`clear()`、行程結束之寫出、失敗時之表現。

## 分冊索引

2026-12-26 起依類型分冊(只搬移,條號、節號、標題與內容不變).他處所引之「rulebook.md 之某條」依下表找到所在之檔.新增規則時編號續用、寫入所屬分冊,並更新本表.

| 檔 | 內容 | 條號或節 |
|---|---|---|
| `rulebook.md`(本檔) | 總說明、使用方式之軸、站點狀態、測試對照 | 〈一、使用方式之軸〉、〈三、站點狀態〉、〈三之一、測試對照〉 |
| `rulebook_transport.md` | 打包與路徑推導、formatter 解析、`clear()`、unref、worker 結束、自動清理時序 | R1～R7、R9～R11、R13、R15、R16、R20、R21 |
| `rulebook_write.md` | 寫檔失敗政策、同步驗證、資料夾判定、fdLog、事件、列舉層數、結束中之告知 | R8、R12、R14、R17～R19、R22、R25 |
| `rulebook_stats.md` | 本輪統計(`getStats()`、`resetStats()`)之位置與口徑、msg 與 event 之取法、輸出遮罩與記憶體有界、`statsKeep` 與 `statsIgnoreEvents` | R23 |
| `rulebook_opt.md` | `WSyslog` 與 `clear` 之 opt 鍵一律經 wsemi `getOptReader` 讀取:逐鍵之處置、嚴格鍵、讀取順序、警告次數、固定訊息 | R24 |
| `rulebook_breaking.md` | 已知限制、破壞性與可見行為變更紀錄 | 〈四、已知限制〉、〈五、破壞性/可見行為變更紀錄〉 |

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

本節各條已分冊,所在之檔見〈分冊索引〉.

## 三、站點狀態(2026-10-14 run02 實作後,以 §二之盤點指令實跑;行號於 2026-12-29 sy1839 改動後逐列對照原始碼重核,此前各次重核見 §二各規則之修訂紀錄)

| 規則 | 站點 | 狀態 |
|---|---|---|
| R1 | `src/*.mjs` 頂層 | 已套:盤點 0 筆(修前 `src/WSyslog.mjs:16`、:17) |
| R2 | `src/*.mjs` | 已套:盤點 0 筆(修前即 0 筆) |
| R3 | `src/WSyslog.mjs:30`(`getFpFormatter` :28-33 函式內,唯一一處);`src/resolveFormatter.mjs` 不讀 `import.meta` | 已套 |
| R4 | `src/resolveFormatter.mjs`(a)~(d);`src/WSyslog.mjs:24-33`(快取)、:477(首次 `WSyslog()` 時呼叫) | 已套 |
| R5 | `toolg/gDistRollup.mjs` 之 external 與 globals(`'pino'`);`src/WSyslog.mjs:462-464`(瀏覽器版 pino 同步拋) | 已套 |
| R6 | `src/WSyslog.mjs` options(名稱與語意不變,`fdLog` 改傳絕對路徑仍為字串);事件名 `wsyslogFormatterError`(`src/WSyslog.mjs`、`src/formatter.mjs` 各一處);sk1209 只增:options 之 `sabFail`、事件參數之 `text`(任一端為舊版者忽略之,見 R25 規則五) | 已套 |
| R7 | `test/tools/kit.mjs` 之 `buildPkg`(副本 + spawn 執行 `toolg/gDistRollup.mjs`)、`test/unit-bundle.test.mjs` | 已套 |
| R8 | 規則一 `src/WSyslog.mjs:469-474`(訊息 `msgCreateFail` :150-160);規則二 `src/formatter.mjs:174-194`(切檔重建、內層 error 監聽)、:33-108(`recordFail`、`textErr`、`report`);規則三 `src/WSyslog.mjs:523-555`(監聽與轉發;`emitWriteError` :526-527 為唯一轉發點,事件名 `writeError`)、:836-838(dead 後不寫);規則四 `src/WSyslog.mjs` 之 `cleared`、`noticeAfterClear` 與 `wrap` 內之判斷;規則五 `src/formatter.mjs:139-148`(`reportOnce`)、:185(`'error'` 監聽)、:214(寫入回呼)、:137、:190-191(`opened`)、:231-244(`final` 等全部 `'close'`) | 已套 |
| R9 | `src/WSyslog.mjs:717-763`(`clear`;盤點 `.flush(` 0 筆);規則二 :718-721(`genPm(` 1 處) | 已套 |
| R10 | `src/WSyslog.mjs:517` | 已套 |
| R11 | `src/WSyslog.mjs:738`(terminate 時 R8 之監聽仍在) | 已套 |
| R12 | `src/WSyslog.mjs:137-139`(`isTimeZone`)、:433(timeZone 之 `rd.strict`)、:471-474(fdLog 可建立);`src/formatter.mjs:150-167`(`getTimeKey`:日期鍵取自 `datems2strTZ`／`datems2str`,時區無效即拋錯,規則二) | 已套 |
| R13 | `src/WSyslog.mjs:503` | 已套 |
| R14 | `src/WSyslog.mjs` `isFolder` 及其 2 處使用(fdLog 驗證、cleanLogs)(盤點 `fsIsFolder(` 1 筆) | 已套 |
| R15 | `src/formatter.mjs:224-245`(`final`,判斷於 :228;另 :179 切檔時不 end 已毀損之串流) | 已套 |
| R16 | `package.json` | 已套(無 `exports`) |
| R17 | `src/WSyslog.mjs:467`(`fdLogAbs`)、:471、:472、:507(formatter options)、:652-686(cleanCore 讀刪以 fdLogAbs,事件 fp 以原 fdLog) | 已套 |
| R18 | `src/WSyslog.mjs:425`、:439(`rd.strict`、`rd` 之預設);`src/formatter.mjs:115-118`、:121-124 | 刻意不收斂(兩處值相同) |
| R19 | `src/WSyslog.mjs:527`(`writeError`)、:676(`'delete'`)、:835(等級事件,`wrap` 經 :858-863 套六等級);文件站點 `src/WSyslog.mjs:364`(JSDoc)、`README.md`〈Errors〉;盤點 `emit('error'` 0 筆;規則二之 `emitEv` `src/WSyslog.mjs`(函數 `emitEv`)、`MSG_LISTENER_FAIL` | 已套 |
| R20 | `cleanCore` `src/WSyslog.mjs:652-686`(`auto && cleared` 之判斷 :670)、`cleanLogs` :687、`cleanAuto` :688;首次清理 :694-697(唯一一處 `setImmediate` 排程);每小時 :700-702;`stopAutoClean` :706-712(`clearImmediate` 與 `clearInterval` 只在此);clear 內 :723 呼叫一次;文件站點 `src/WSyslog.mjs:364`、`README.md`〈Notes〉 | 已套 |
| R21 | `src/WSyslog.mjs` 之 JSDoc `@returns` 與 `clear` 之註解;`README.md`〈Usage〉 | 已套 |
| R22 | `src/WSyslog.mjs:386`(JSDoc 範例)、`README.md:55`、`g.mjs:20`、`test/unit-basic.test.mjs:24`、`test/unit-clear.test.mjs:84`(皆 `{ levelLimit: 1 }`) | 已套 |
| R24 | `src/WSyslog.mjs:137-139`(`isTimeZone`)、:42-43(`CLEAR_TIME_LIMIT_*`)、:150-160(`msgCreateFail`)、:422(`getOptReader` 與 `keys`)、:425-429(fdLog)、:433(timeZone)、:436(numKeep 之 `rd.strictInt`)、:439(interval)、:441-445(numKeep 之預設)、:471-474(fdLog 不可建立之訊息)、:726-727(clear 之 `keys` 與 `timeLimit`);文件站點 JSDoc :355-364、`README.md`〈Options〉、〈Breaking changes〉 | 已套(逐鍵表見 R24 規則一) |
| R23 | `src/WSyslog.mjs` 之 `STATS_*` 常數、`cutText`、`isErr`、`errMsgText`、`serializeMsg`、`isBoxed`、`boxedValue`、`toWritten`、`toText`、`maskText`、`pickEventMsg`、`snapIgnoreEvents`;:646(`pino({ serializers: { event, msg } }, transport)`,K14 與規則三);:447-459(兩個 opt 鍵之讀取,共用 R24 之 `rd`);:765-822(`resetStats`、`recordStats`、`getStats`);:834(`wrap` 內先於 `emitEv` 呼叫);:866-867(`ev.getStats`、`ev.resetStats`);文件站點 JSDoc :360-364、:378-382、`README.md`〈Run statistics〉 | 已套 |
| R25 | `src/WSyslog.mjs:46-132`(`FAIL_SAB_*`、`FAIL_READ_*`、`readFail` :55-70、`MSG_EXIT_LOSS`、`markExit`、`relayTail`、`keepRelayLast`、`writeStderrSync`)、:479-487(`markExit()`、`bornExiting`、`sabFail`)、:509(options)、:519-521(`keepRelayLast`)、:544-553(`nFailRecv`、`onFormatterError`)、:557-624(`noticeLoss`、`relayFail`、`checkExit`、兩個方法之包裝)、:845-847(`wrap` 內遲到紀錄);`src/formatter.mjs:23-60`(共享記憶體格式、`recordFail`)、:63-74(`textErr`)、:77-108(`report`);文件站點 `src/WSyslog.mjs:364`(JSDoc)、`README.md`〈Errors〉之 Incomplete writes、〈Breaking changes〉 | 已套 |

## 三之一、測試對照(`npm test`:`mocha --parallel "test/*.test.mjs" --timeout 180000`)

| 測試檔 | 涵蓋規則 | 案數 |
|---|---|---|
| `test/unit-basic.test.mjs`(原 basic) | U1 寫出 | 1 |
| `test/unit-clear.test.mjs`(原 clear) | clear 語意、冪等、子程序退出、壓測、clear 之後再寫不寫出且宿主存活(R8 規則四)、讀取 opt 期間再呼叫 clear 得同一 Promise(R9 規則二) | 9 |
| `test/unit-cleanLogs.test.mjs`(原 cleanLogs) | numKeep、delete 事件之 fp 格式(R17 相容)、R20(首次清理於下一輪次、首批事件同步/await 後可收、建立後立即 clear 不清理且可退出、delete 監聽器內 clear 即停而手動清理不受限)、資料夾不存在時之清理 | 12 |
| `test/unit-timeZone.test.mjs`(原 timeZone) | timeZone 檔名(真實時間) | 2 |
| `test/unit-timeZoneDst.test.mjs` | R12 規則二(日期鍵與系統時區及其夏令時間無關:子程序以 `env.TZ` 指定系統時區、假時鐘、`test/fixtures/dst-key.mjs`;春季空窗 hr/day、秋季重複小時、與系統時區相同、未給、系統無夏令、Pacific/Apia 跳日、系統 6 種 × timeZone 7 種之格網、無效 timeZone 直呼 formatter 拋錯、`isTimeZone` 接受者必建得出鍵) | 10 |
| `test/unit-bundle.test.mjs` | R1、R2、R3(靜態);建置(R5、R7:副本執行 `toolg/gDistRollup.mjs` 之離開碼/警告、產出檔名、external);U2~U9;R4/R16(解析落點);R25、R8 規則五於打包版(退出訊息、結束中之寫檔失敗) | 18 |
| `test/unit-resolveFormatter.test.mjs` | R4 (a)~(d)、載入時不解析、上一層 `package.json` 無法判為本套件之 14 種變體不採用同層同名檔(`isPkgRoot` 之 `fsReadJson` 判定,2026-12-07 sl916)、BOM 開頭依去 BOM 後之內容判定之 2 案(2026-12-09 sk1209b) | 9 |
| `test/unit-fdLog.test.mjs` | R8(不可建立〔含固定訊息不回顯路徑 2 案,R24;注入錯誤碼驗 SL4 白名單兩向 1 案〕、被刪重建、換成檔案、`writeError` 事件、無人監聽)、R12、R14、R15、R17、R19(失敗不觸發 `'error'`、各等級方法只觸發同名事件) | 12 |
| `test/unit-lifecycle.test.mjs` | R9、R10、R11、R12(timeZone 無效之 V19 固定訊息,R24) | 7 |
| `test/unit-exit.test.mjs` | R25、R8 規則五、R6(K15 退出訊息:放棄時出現、資料完整時不出現、不重複通報、監聽器上限門檻;K16 寫檔失敗之通報、逐次、單一出口與去重、任一端舊版;2026-12-28 sl1726 增共享記憶體之讀取端、關閉時失敗、`clear()` 逾時) | 41 |
| `test/unit-formatterFail.test.mjs` | R8 規則五、R25 規則四(直接呼叫 formatter 並替換 `fs`:收尾等全部內層串流關閉;共享記憶體捨最舊、恰容得下與少 1 位元組、至多 8 次、單次容不下〔含不動先前已記入者〕、非字串欄位為 null、改寫期間位元組數為 0) | 8 |
| `test/unit-listener.test.mjs` | R19 規則二(監聽者拋錯或回傳被拒之 Promise 時,其餘監聽者照常收到、log 方法不拋錯、宿主存活、照常寫檔、每實例只告知一次) | 4 |
| `test/unit-opt.test.mjs` | R24(fdLog 非字串/空字串/含 NUL、opt 非一般物件、嚴格鍵之序與先於警告、未給之預設、timeZone 無效、numKeep 無效與有效值之轉換、嚴格鍵讀取拋錯、interval 之警告、繼承之鍵不讀、clear 之 timeLimit 與其警告、讀取順序〔`debug`、`funLog` 最後〕、警告每行程每鍵一次) | 16 |
| `test/unit-pathchars.test.mjs` | R13 | 4 |
| `test/unit-stats.test.mjs` | R23(計數、依 event、最近則與輪替、statsKeep 與 statsIgnoreEvents 之有效值/無效值/邊界/debug 警告/快照、opt 須為一般物件且只讀自有屬性(V4)、讀取拋錯之警告與每鍵只取一次(V11、K9)、36 種呼叫形式與 log 檔逐案比對、值為 Error 物件之引數〔K14:寫出與統計皆為 message 字串,2026-12-07 sl916 mutcheck 補特徵測試、sl916b 改為斷言一致〕、遮罩與截斷與邊界、有界、快照、resetStats、不改變寫出與事件、統計先於 emit、統計內部失敗隔離、clear 後、dist 載入、物件值取其寫出之值而 `toJSON` 只呼叫一次〔取自 `err.message` 者之次數另釘〕、同一個 `Error` 兼為 event 與 msg、包裝物件依內部槽判定、msg 為函數、Symbol 或其 `toJSON` 之回傳無法寫成 JSON 者仍寫出該筆) | 36 |

共用工具:`test/tools/kit.mjs`(不帶 `.test.`,不被 mocha 收集);故障注入 `test/fixtures/preload-ts-worker.mjs`(經子程序之 `NODE_OPTIONS=--import=` 載入);暫存一律 `test/_tmp/<案名>/`,各檔 `after` 清除。
