import path from 'path'
import fs from 'fs'
import { fileURLToPath, pathToFileURL } from 'url'
import get from 'lodash-es/get.js'
import evem from 'wsemi/src/evem.mjs'
import evEmit from 'wsemi/src/evEmit.mjs'
import genPm from 'wsemi/src/genPm.mjs'
import isstr from 'wsemi/src/isstr.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import chkPath from 'wsemi/src/chkPath.mjs'
import chkValues from 'wsemi/src/chkValues.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import getDiagBriefErr from 'wsemi/src/getDiagBriefErr.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import date2strTZ from 'wsemi/src/date2strTZ.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
import fsExists from 'wsemi/src/fsExists.mjs'
import fsIsFolder from 'wsemi/src/fsIsFolder.mjs'
import pino from 'pino'
import resolveFormatter from './resolveFormatter.mjs'


//fpFormatter, transport worker目標formatter.mjs之實體路徑, 首次WSyslog()時解析並快取, 解析失敗不快取(規則帳本R3、R4)
//不可於頂層宣告__filename/__dirname: rollup輸出umd/cjs時以引用__filename之墊片取代import.meta.url且不避讓該名, 同名頂層宣告(本檔或同一bundle內任一模組)使載入即TDZ(R1);
//亦不可改用import.meta.dirname/filename/resolve, umd/cjs輸出會換成undefined(R2)
let fpFormatter = ''
let getFpFormatter = () => {
    if (fpFormatter === '') {
        fpFormatter = resolveFormatter({ fpSelf: fileURLToPath(import.meta.url), cwd: process.cwd() }).fp
    }
    return fpFormatter
}


//EVENT_FORMATTER_ERROR, formatter(worker內)經thread-stream之EVENT協定回報寫檔錯誤之事件名, 須與src/formatter.mjs一致;
//屬跨版契約(規則帳本R6), 不可為'error'(舊版主緒無監聽時EventEmitter會拋)
let EVENT_FORMATTER_ERROR = 'wsyslogFormatterError'


//clear之opt.timeLimit(逾時保險毫秒)之預設與上限: 上限為setTimeout可表示之最大延遲(超出者Node改為1毫秒), 超出者視為未給(輸入參數之檢測機制K3〈超出範圍亦同〉)
let CLEAR_TIME_LIMIT_DEFAULT = 60 * 1000
let CLEAR_TIME_LIMIT_MAX = 2147483647


//寫檔失敗之共享記憶體(傳給formatter之options.sabFail; 格式須與src/formatter.mjs一致, 屬跨版契約R6只增不改):
//Int32[0]為失敗次數, Int32[1]為JSON位元組數(0為尚無內容或改寫中), 第FAIL_SAB_HEAD位元組起為JSON陣列: 最近數次失敗之{ i, message, code, syscall, path }, i為第幾次(自1起)
let FAIL_SAB_BYTES = 64 * 1024
let FAIL_SAB_HEAD = 8
let FAIL_READ_TRY = 5 //讀取次數上限
let FAIL_READ_WAIT = 20 //改寫中時每次至多等待之毫秒; 改寫只需微秒級, 逾此者多為worker於改寫中被終止


//readFail, 讀出寫檔失敗之共享記憶體內之紀錄; worker可能同時改寫(R25), 故讀出前後之次數與位元組數須不變且末筆即該次數才採用, 否則重讀; 讀不出時回傳[]
let readFail = (sabFail) => {
    let ia = new Int32Array(sabFail, 0, 2)
    for (let k = 0; k < FAIL_READ_TRY; k++) {
        try {
            let n = Atomics.load(ia, 0)
            let nByte = Atomics.load(ia, 1)
            let rs = JSON.parse(Buffer.from(sabFail, FAIL_SAB_HEAD, nByte).toString('utf8'))
            if (rs[rs.length - 1].i === n && Atomics.load(ia, 0) === n && Atomics.load(ia, 1) === nByte) {
                return rs
            }
        }
        catch (err) {}
        Atomics.wait(ia, 1, 0, FAIL_READ_WAIT) //位元組數不為0時立即返回
    }
    return []
}


//MSG_EXIT_LOSS, 行程結束中未能確認寫出完成時之固定訊息(規則帳本R25), 不含日誌內容、路徑與相依之錯誤文字
let MSG_EXIT_LOSS = 'w-syslog: process is exiting before all logs were confirmed written, some logs may be lost; await log.clear() before the process ends'


//MSG_AFTER_CLEAR, clear()之後呼叫log方法時之固定訊息(規則帳本R8規則四), 不含日誌內容
let MSG_AFTER_CLEAR = 'w-syslog: a log method was called after clear(), the log was not written'


//MSG_LISTENER_FAIL, 使用端之事件監聽者拋錯或回傳之Promise被拒時之固定訊息(規則帳本R19), 其後附錯誤摘要(類型與白名單內之代碼), 不含錯誤文字與日誌內容
let MSG_LISTENER_FAIL = 'w-syslog: an event listener threw or rejected, later ones of this logger are not reported'


//TEXT_UNSERIALIZABLE, msg或event之toJSON拋錯(或不可讀)時所寫出之文字: 逐字同pino對無法序列化者所寫, 使log檔內容不變而統計與之相同(R23規則三)
let TEXT_UNSERIALIZABLE = '[unable to serialize, circular reference is too complex to analyze]'


//markExit, 記行程是否結束中(R25): 'exit'掛勾內事件迴圈不再執行, transport之'error'與worker之訊息永不送達, 須就地同步判定;
//整個模組只掛一次, 以prependListener使其先於pino之退出掛勾(pino於其內呼叫transport之flushSync與end)
//本模組於'exit'共掛2個監聽器(本者與relayTail), 上限同額調高, 使宿主之MaxListeners警告門檻不變; 上限0(不設限)者不動
let exiting = false
let exitMarked = false
let markExit = () => {
    if (exitMarked) {
        return
    }
    exitMarked = true
    let nMax = process.getMaxListeners()
    if (nMax > 0) {
        process.setMaxListeners(nMax + 2)
    }
    process.prependListener('exit', () => {
        exiting = true
    })
}


//relayQueue, 行程結束中待補發之'writeError'(R25): 其監聽器屬使用端之碼, 若於pino各退出掛勾之間呼叫process.exit(), 其後之掛勾(含其他實例之寫出)不再執行,
//故先排入佇列, 由排在其後之'exit'監聽器relayTail發出
let relayQueue = []
let relayDone = false
let relayTail = () => {
    relayDone = true
    relayQueue.splice(0).forEach((f) => f())
}


//keepRelayLast, 使relayTail排在目前已掛之'exit'監聽器(含pino之退出掛勾)之後; 建立實例後與worker就緒後(pino於此時改掛退出掛勾)各呼叫一次
let keepRelayLast = () => {
    process.removeListener('exit', relayTail)
    process.on('exit', relayTail)
}


//writeStderrSync, 行程結束中之stderr須同步寫出(console.error於管線可能未送出即結束); 永不拋錯
let writeStderrSync = (s) => {
    try {
        fs.writeSync(2, `${s}\n`)
    }
    catch (err) {}
}


//isTimeZone, 是否為執行環境Intl.DateTimeFormat所接受之時區名稱(worker內formatter以wsemi datems2strTZ取日期鍵, 同依Intl、同一判準, 規則帳本R12): 須為非空之原始字串; 永不拋錯
//以date2strTZ(0, v)判定: 時區無效(非字串、空字串、Intl不接受)回傳'', 有效者於時刻0必得非空字串
let isTimeZone = (v) => {
    return date2strTZ(0, v) !== ''
}


//isFolder, 資料夾判定須跟隨junction/symlink(規則帳本R14), 故須給followLink(wsemi fsIsFolder之預設對連結回false)
let isFolder = (fd) => {
    return fsIsFolder(fd, { followLink: true })
}


//msgCreateFail, fdLog不可建立時之訊息(規則帳本R8規則一、R24): 固定詞彙加系統錯誤碼, 不帶路徑(輸入參數之檢測機制V20: 訊息不回顯輸入值, 路徑屬敏感類)
//rCreate為wsemi fsCreateFolder之結果物件: 代碼為ENOTDIR而路徑本身已存在(檔案或失效之連結)者附(exists and is not a folder), 上層為檔案者同為ENOTDIR而路徑不存在, 故以fsExists分辨; 其error帶wsemi getDiagBriefErr白名單內之其餘錯誤代碼(SYS系統錯誤名與NODE集合, 如EACCES)者附(code X); 無代碼者(如Windows不收之資料夾名, R8規則六)不附
let msgCreateFail = (fdAbs, rCreate) => {
    let m = 'w-syslog: can not create fdLog'
    let code = getDiagBriefErr(get(rCreate, 'error')).errCode
    if (code === 'ENOTDIR' && fsExists(fdAbs)) {
        return `${m} (exists and is not a folder)`
    }
    if (isstr(code)) {
        return `${m} (code ${code})`
    }
    return m
}


//本輪統計(getStats/resetStats)之常數與工具(規則帳本R23)
//統計只存於記憶體, 與寫檔無關; 各上限使統計之記憶體與耗時有界(診斷輸出與遮罩D4): 最近紀錄至多STATS_KEEP_MAX則、各則msg與event之長度、依event計數之不同event數
let STATS_KEEP_DEFAULT = 3 //opt.statsKeep預設值
let STATS_KEEP_MAX = 1000 //opt.statsKeep上限
let STATS_IGNORE_MAX = 100 //opt.statsIgnoreEvents至多項數
let STATS_MSG_MAX = 200 //recent內msg至多保留字元數, 超出截斷並接'...'
let STATS_EVENT_MAX = 100 //event(依event計數之鍵、recent內event)至多保留字元數, 超出截斷並接'...'
let STATS_EVENTS_MAX = 100 //依event計數之不同event至多數, 超出者併入STATS_EVENT_OTHER
let STATS_EVENT_OTHER = '(other)'


//cutText, 字串超過n字元時截斷並接'...'; 截斷點落於代理對之中間時多捨一個碼元, 不留孤立之代理碼元
let cutText = (s, n) => {
    if (s.length <= n) {
        return s
    }
    let t = s.slice(0, n)
    let c = t.charCodeAt(n - 1)
    if (c >= 0xD800 && c <= 0xDBFF) {
        t = t.slice(0, n - 1)
    }
    return `${t}...`
}


//isErr, v是否為Error(instanceof, 他realm之Error不在此列); 永不拋錯(已撤銷之Proxy為false); 統計(pickEventMsg)與寫出(serializeMsg)共用同一判定(R23規則三)
let isErr = (v) => {
    try {
        return v instanceof Error
    }
    catch (err) {
        return false
    }
}


//errMsgText, Error之message文字: message為字串者原樣, 非字串(缺漏、數字、物件等)為''; 讀取拋錯(存取器)為''; 永不拋錯; 統計(msgText)與寫出(serializeMsg)共用同一函數, 使統計之msg與log檔寫出之msg一致(R23規則三)
let errMsgText = (v) => {
    try {
        return isstr(v.message) ? v.message : ''
    }
    catch (err) {
        return ''
    }
}


//serializeMsg, pino之msg序列化器(serializers.msg, 於主緒執行): msg值為Error者(呼叫形式(obj, err)、(null, err)、{ msg: err }等)改寫為其message字串, 否則pino以JSON.stringify寫出{}而遺失內容(R23規則三、K14); 永不拋錯(序列化器拋錯會使log方法拋錯)
//無法以JSON表示者(函數、Symbol, 或toJSON回傳undefined、函數、Symbol)為''(R23規則三之4): 對作為msg引數之後兩類, pino寫出"msg":undefined, 整列不是有效JSON而被formatter捨去, 該筆日誌即遺失; 對函數則不寫msg欄; 其餘值之寫出不變
//subst為取替代物之函數(substWritten): 須先以原值判定是否為Error, 同一Error兼為event與msg時, 其替代物屬event之取法(依其toJSON)
let serializeMsg = (v, subst) => {
    if (isErr(v)) {
        return errMsgText(v)
    }
    v = subst(v)
    try {
        if (typeof v === 'symbol' || isfun(v)) {
            return ''
        }
        let f = (typeof v === 'object' && v !== null) ? v.toJSON : null
        if (isfun(f)) {
            return {
                toJSON: (k) => {
                    let r = f.call(v, k)
                    return (r === undefined || typeof r === 'function' || typeof r === 'symbol') ? '' : r
                },
            }
        }
    }
    catch (err) {}
    return v
}


//isBoxed, 是否為包裝之字串、數字、布林(其原始值亦為true); 三個valueOf以不具該種內部槽之值呼叫即拋TypeError, 故依內部槽判定, 與Symbol.toStringTag、所屬realm、實例自身之toString與valueOf皆無關; 永不拋錯
let unboxes = [String.prototype.valueOf, Number.prototype.valueOf, Boolean.prototype.valueOf]
let isBoxed = (v) => {
    return unboxes.some((f) => {
        try {
            f.call(v)
            return true
        }
        catch (err) {
            return false
        }
    })
}


//boxedValue, 包裝之字串、數字、布林取其寫出之值(依JSON.stringify), 其餘原樣回傳; 永不拋錯
let boxedValue = (v) => {
    try {
        if (isBoxed(v)) {
            return JSON.parse(JSON.stringify({ toJSON: () => v })) //經外層物件之toJSON交出, 不呼叫v自身之toJSON
        }
    }
    catch (err) {
        //自身之toString或valueOf拋錯者, 照一般物件處理
    }
    return v
}


//toWritten, 物件值(msg、event)將寫出之值(R23規則三), 依JSON.stringify之規則: 有toJSON者為其回傳值, 包裝之字串、數字、布林為其原始值; 永不拋錯
//回傳{ v, w, out }: v為原值, w為將寫出之值(供統計), out為改交pino之值: 其toJSON只回傳已取得之值, 使使用端之toJSON只呼叫一次而寫出之文字不變
let toWritten = (v) => {
    try {
        let f = v.toJSON
        if (!isfun(f)) {
            return { v, w: boxedValue(v), out: v }
        }
        let r = f.call(v, '')
        return { v, w: boxedValue(r), out: { toJSON: () => r } }
    }
    catch (err) {
        return { v, w: TEXT_UNSERIALIZABLE, out: TEXT_UNSERIALIZABLE }
    }
}


//toText, 轉字串: 字串原樣; 數字/布林/bigint轉字串(NaN與±Infinity寫出為null, 故為''); 其餘(物件、函數、symbol、undefined、null)為''; 永不拋錯
//不分辨Error: 呼叫端直接給予之Error由msgText先取其message, toJSON回傳之Error寫出為物件, 故為''
let toText = (v) => {
    if (isstr(v)) {
        return v
    }
    if (Number.isFinite(v) || typeof v === 'boolean' || typeof v === 'bigint') {
        return String(v)
    }
    return ''
}


//maskText, 輸出通道(getStats)之文字: 先經wsemi maskDiagText遮憑證(診斷輸出與遮罩D3, 只遮憑證)再截斷至n字元, 避免截斷點留下殘缺之憑證; maskDiagText自身有長度上限且永不拋錯(失敗回'***')
let maskText = (s, n) => {
    return cutText(toText(maskDiagText(s, [])), n)
}


//findSub, 於toWritten之結果陣列中找原值為v者, 無則undefined
let findSub = (subs, v) => {
    return subs.find((t) => t.v === v)
}


//pickEventMsg, 自log方法之引數取event與msg(未遮罩未截斷之原字串), 對應pino實際寫出之msg(呼叫形式: (obj, msg?)、(err, msg?)、(str|num|bool)、(null|undefined, msg)):
//第2引數非undefined者即msg(含''; 非文字者為''), 否則物件取obj.msg(非undefined者, 含''、null)、無則取obj.err.message, Error取其message; event取obj.event(寫出為字串者, 否則為'');
//物件值先經toWritten取其將寫出之值, 使與log檔一致; msg一律轉為字串(toText); 不還原pino之printf式插值(%s等; 物件為第2引數而其後另有引數者亦由pino併為一個字串, 統計為''); 讀取拋錯(存取器、已撤銷之Proxy)之欄位視為空字串; 永不拋錯
//subs為已取過將寫出之值之物件(toWritten之結果), 供pino之序列化器取用, 使用端之toJSON不重複呼叫
let pickEventMsg = (args) => {
    let event = ''
    let msg = ''
    let subs = []
    let safe = (fn) => {
        try {
            return fn()
        }
        catch (err) {
            return undefined
        }
    }
    let written = (v) => {
        if (typeof v !== 'object' || v === null) {
            return v
        }
        let t = findSub(subs, v)
        if (!t) {
            t = toWritten(v)
            subs.push(t)
        }
        return t.w
    }
    //msgText, msg值之文字; Error由serializeMsg改寫為其message字串, 不經其toJSON
    let msgText = (v) => {
        return isErr(v) ? errMsgText(v) : toText(written(v))
    }
    try {
        let a0 = args[0]
        let a1 = args[1]
        if (args.length > 2 && typeof a1 === 'object' && !isErr(a1)) {
            a1 = ''
        }
        if (typeof a0 === 'object' && a0 !== null) {
            if (isErr(a0)) {
                msg = (a1 !== undefined) ? msgText(a1) : msgText(safe(() => a0.message))
            }
            else {
                let e = written(safe(() => a0.event))
                if (isstr(e)) {
                    event = e
                }
                if (a1 !== undefined) {
                    msg = msgText(a1)
                }
                else {
                    let m = safe(() => a0.msg)
                    msg = (m !== undefined) ? msgText(m) : msgText(safe(() => a0.err.message))
                }
            }
        }
        else if (a0 === null || a0 === undefined) {
            msg = msgText(a1)
        }
        else {
            msg = toText(a0)
        }
    }
    catch (err) {
        //永不拋錯, 取不到者維持空字串
    }
    return { event, msg, subs }
}


//snapIgnoreEvents, opt.statsIgnoreEvents之檢測與快照: 須為至多STATS_IGNORE_MAX項之陣列且每項皆為非空字串(稀疏陣列之空洞與存取器元素亦不合), 通過者回其副本(檢測之值即使用之值), 否則回null
let snapIgnoreEvents = (v) => {
    if (!Array.isArray(v) || v.length > STATS_IGNORE_MAX) {
        return null
    }
    let r = chkValues(v, 'S1', 'opt.statsIgnoreEvents')
    return r.ok ? r.vs : null
}


/**
 * 輸出log
 *
 * @class
 * @param {Object} [opt={}] 輸入設定物件，須為一般物件（原型為Object.prototype或null），各鍵只讀其自有屬性且每鍵只讀一次，繼承之鍵視為未給；因讀取下列嚴格鍵（fdLog、timeZone、numKeep），opt給了而非一般物件（陣列、函數、字串、數字、類別實例、Map等）或不可讀（已撤銷之Proxy）時同步拋錯'invalid opt: must be a readable object'；嚴格鍵依fdLog、timeZone、numKeep之序檢查，皆先於建立資料夾、啟動transport worker與一般鍵之警告；未給(undefined、null)時各鍵取預設，預設{}
 * @param {String} [opt.fdLog='./_logs'] 輸入儲存log資料夾字串，亦為自動清理刪除舊log檔之資料夾，須為非空字串且不含NUL字元，未給(undefined、null)取預設；為寫入與刪除目標，給了而無效即同步拋錯、不改用預設：非原始字串（含包裝String）、空字串或讀取拋錯為'invalid opt.fdLog: must be a non-empty string'，含NUL字元為'invalid opt.fdLog: must not contain a NUL character'（皆不帶輸入值），預設'./_logs'
 * @param {String} [opt.interval='day'] 輸入儲存log時分檔模式字串，可選'day'、'hr'，分別代表每日或每時分檔，給了而非上列之值或讀取拋錯者視為未給、改用預設（opt.debug為true時警告），預設'day'
 * @param {String} [opt.timeZone=null] 輸入時區字串（IANA格式如'Asia/Taipei'、'UTC'，須為執行環境Intl.DateTimeFormat所接受者），用於決定切檔邊界與檔名（檔名之日期與小時為該時區之牆鐘，以Intl由時刻取得，與系統時區及其夏令時間無關），未給(undefined、null)代表使用系統時區；決定切檔邊界與檔名，給了而無效（非原始字串、空字串、非有效時區名稱或讀取拋錯）即同步拋錯"invalid opt.timeZone: must be an IANA time zone name on this runtime, e.g. 'Asia/Taipei'"（不帶輸入值）、不改用系統時區，預設null
 * @param {Number|String} [opt.numKeep] 輸入保留log檔案數量正整數（數字字串轉換後使用），超出最舊檔將被自動刪除，未給(undefined、null)時於day模式為365、hr模式為365*24（約等同保留一年）；決定自動刪檔之時機，給了而非正整數（0、負數、小數、Infinity、超出安全整數、'0x10'等非十進位字串、非數字）或讀取拋錯即同步拋錯'invalid opt.numKeep: must be a positive integer'（不帶輸入值）、不改用預設
 * @param {Number|String} [opt.statsKeep=3] 輸入本輪統計之getStats().recent至多保留最近幾則fatal/error級紀錄，有效整數（0～1000，數字字串轉換後使用），0代表不保留紀錄內容（各計數仍統計），給了而非預期者視為未給、改用預設，預設3
 * @param {Array} [opt.statsIgnoreEvents=[]] 輸入不計入本輪失敗之event名稱陣列（元素須為非空字串，至多100個，與紀錄之event全字串比對），fatal/error級紀錄之event在此陣列內者仍計入count與errorByEvent，但不計入errorCount、不進入recent，給了而非預期者（含任一元素不合）視為未給、改用預設，預設[]
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.interval、opt.statsKeep、opt.statsIgnoreEvents非預期或讀取拋錯而改用預設時輸出警告布林值，須恰為true才生效，預設false；警告只含鍵名與預設，不含傳入之值，出口為opt.funLog（函數，未給則console.warn），同一鍵每個行程只警告一次（跨實例、跨funLog合計，第二個實例之同一無效鍵不再警告）；嚴格鍵（fdLog、timeZone、numKeep）給了而無效為拋錯，不經警告
 * @param {Function} [opt.funLog=null] 輸入警告輸出函數，僅opt.debug為true時才讀，預設null
 * @returns {Object} 回傳log物件，提供fatal、error、warn、info、debug、trace紀錄函數，cleanLogs手動清理函數，及clear顯式關閉函數（回傳Promise，將殘餘log寫出後結束transport worker並停止清理計時器，附逾時保險預設60000ms可由clear之opt.timeLimit調整（有效整數1～2147483647毫秒，數字字串轉換後使用；clear之opt須為一般物件、只讀自有屬性，給了而非預期、超出範圍或讀取拋錯者視為未給、改用預設，clear之opt.debug為true時經其opt.funLog或console.warn警告且不含傳入之值，同一鍵每個行程只警告一次），逾時時直接終止worker、可能遺失尚未寫出之log並記於stderr，冪等；自呼叫clear起，log方法不再寫出亦不終止宿主，已啟用等級（info以上；debug、trace本不寫出故不告知）之首次呼叫以stderr一列與一次'writeError'事件告知）。log物件為事件物件：呼叫各等級紀錄函數時觸發同名事件（payload為{ args }），cleanLogs刪檔時觸發'delete'事件（payload為{ fp, fn }）；監聽器拋錯或其回傳之Promise被拒時，同一事件之其餘監聽器照常收到，不影響log方法與宿主（以未覆寫log.emit為前提），每個log物件首次發生時於stderr記一列（不含錯誤訊息）；建立時之首次清理於WSyslog回傳後之下一個事件迴圈輪次執行，建立後立即掛上之監聽器可收到其事件，於此之前即呼叫clear者不執行首次清理；clear被呼叫後即停止自動清理（於自動清理之'delete'監聽器內呼叫者，其餘舊檔亦不再刪除；手動cleanLogs不受限）；寫檔失敗或transport出錯時不終止宿主，改觸發'writeError'事件（payload為Error物件，寫檔失敗者之code、syscall、path為字串，無則為null；無人監聽時不拋）並記於stderr；'error'事件只代表呼叫error函數，不承載寫檔失敗。寫入或關閉log檔失敗而緊接clear或行程結束者亦通報；行程結束中才補發者，於寫出其餘紀錄之退出掛勾之後、仍在'exit'事件內同步呼叫'writeError'監聽器（僅同步工作生效），逐次通報（僅最近至多8次附詳情，更早者只於stderr記次數）。clear之resolve不保證全部紀錄已寫出：相依thread-stream之每次等待至多約10秒即放棄（stderr有'w-syslog transport error'並觸發'writeError'，如'end() took too long (10s)'）、clear逾時（stderr有'w-syslog clear: timeout'）、寫檔失敗（'writeError'）等情形皆可能缺漏，須知是否完整者於clear前監聽'writeError'並留意stderr。行程結束中（自然結束或process.exit()）未能確認寫出完成時（相依放棄等待、transport已收尾後仍呼叫已啟用等級（info以上）之紀錄函數，或呼叫建立於'exit'掛勾內之log物件之此類函數），stderr同步寫出一行固定訊息'w-syslog: process is exiting before all logs were confirmed written, some logs may be lost; await log.clear() before the process ends'（不含日誌內容，不改離開碼；相依確認收尾完成者不出現；本訊息表示未能確認，不代表必然遺失；行程被信號或強制終止者，或先於本logger註冊之'exit'監聽器呼叫process.exit()而略過其後之退出掛勾（含寫出）者，無法寫出）。opt給了而非一般物件、opt.fdLog、opt.timeZone、opt.numKeep給了而無效、opt.fdLog不可建立（訊息為固定詞彙加系統錯誤碼，如'w-syslog: can not create fdLog (code ENOTDIR)'，錯誤碼只取wsemi getDiagBriefErr白名單內之系統錯誤名稱，白名單外者不附；路徑已存在且非資料夾者為'w-syslog: can not create fdLog (exists and is not a folder)'；Windows上不存在而名稱以點或空白結尾、或為不含副檔名之保留名者拒絕建立且無尾註，皆不帶路徑）、formatter解析不到、或pino被以瀏覽器版打包時，WSyslog同步拋錯。log物件另提供getStats與resetStats兩個本輪統計函數（只存於記憶體、與寫檔無關，不改變寫出之內容與事件，clear之後仍可呼叫）：getStats()回傳快照物件{ startTime, count, errorCount, errorByEvent, recent }——startTime為建立或最近一次resetStats之時間（毫秒時間戳），count為fatal、error、warn、info、debug、trace各等級方法之呼叫次數（含pino預設即濾除而不寫出之debug、trace，亦含transport出錯後不再寫出者），errorCount為fatal與error之次數（不含opt.statsIgnoreEvents所列event，即「本輪有無錯誤」之判準），errorByEvent為fatal與error依event之次數（含statsIgnoreEvents所列者；無event者之鍵為空字串，不同event至多100個，超出者併入'(other)'），recent為最近opt.statsKeep則fatal/error級紀錄（不含statsIgnoreEvents所列）之陣列，由舊至新，每則為{ level, event, msg, time }（msg與event為pino實際寫出之值轉為字串：Date、包裝物件與帶toJSON者取其寫出之值，event欄位與以msg欄位或第2引數給予之msg，其toJSON每筆只呼叫一次且先於事件監聽器，msg取自err欄位或第1引數之Error之message者，其toJSON於該message寫於err內時另被呼叫一次（拋錯或回傳BigInt者兩次）；msg寫出為物件、陣列或null（含NaN、Infinity，及toJSON回傳Error者）者、無法以JSON表示者（函數、Symbol，寫出為空字串）與event寫出非字串者為空字串；不還原pino對其後引數之併接（%s插值、第2引數為物件而其後另有引數者），巢狀內容拋錯而pino改寫為固定文字者msg為空字串；皆經wsemi maskDiagText遮憑證，msg至多200字元、event至多100字元；time為毫秒時間戳）；resetStats()將全部統計歸零並重設startTime
 * @example
 * import fs from 'fs'
 * import _ from 'lodash-es'
 * import w from 'wsemi'
 * import WSyslog from './src/WSyslog.mjs'
 *
 * w.fsCleanFolder('./_logs')
 *
 * let log = WSyslog()
 * log.info({ event: 'runner', msg: 'start' })
 * log.warn({ event: 'monitor-memory', msg: 'usage-high', ratio: 85.4 })
 * log.error({ event: 'crash', msg: 'db connection', code: 500 })
 *
 * //本輪統計(只存於記憶體): 各等級次數、fatal/error之次數與依event之次數、最近之fatal/error紀錄
 * let st = log.getStats()
 * console.log(st.errorCount, st.errorByEvent, st.recent[0].msg)
 * // 1 { crash: 1 } db connection
 * log.resetStats() //歸零, 供下一輪重新統計
 *
 * await log.clear() //顯式關閉, flush殘餘log並終止transport worker, 之後呼叫log方法者不寫出(已啟用等級之首次呼叫於stderr告知)
 *
 * let vpfs = w.fsTreeFolder('./_logs', { levelLimit: 1 }) //log檔皆直接位於fdLog下, 只列第1層
 * // console.log('vpfs', vpfs)
 *
 * let fp = _.get(vpfs, `0.path`, '')
 *
 * let jj = fs.readFileSync(fp, 'utf8')
 * console.log(jj)
 * // {"level":30,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"runner","msg":"start"}
 * // {"level":40,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"monitor-memory","msg":"usage-high","ratio":85.4}
 * // {"level":50,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"crash","msg":"db connection","code":500}
 *
 */
function WSyslog(opt = {}) {

    //ev
    let ev = evem()

    //emitEv, 對使用端監聽者派發事件之唯一站點(R19): 經wsemi evEmit逐一呼叫, 一個監聽者拋錯或其回傳之Promise被拒時, 其餘監聽者照常收到, 不外拋亦不成為未處理之拒絕
    //須給funError: 未給時evEmit以'error'事件通報, 而'error'為呼叫log.error()之等級事件; 每實例只於stderr告知一次, 以免每筆log皆拋錯者洗版
    let noticedListener = false
    let optEmit = {
        funError: (err) => {
            if (!noticedListener) {
                noticedListener = true
                writeStderrSync(`${MSG_LISTENER_FAIL} ${getDiagBriefErr(err, { format: 'text' })}`)
            }
        },
    }
    let emitEv = (name, payload) => {
        evEmit(ev, name, [payload], optEmit)
    }

    //rd, opt之各鍵一律經wsemi getOptReader讀取(輸入參數之檢測機制V4丙、V11; 規則帳本R24): opt須為一般物件(原型為Object.prototype或null)、只讀自有屬性(繼承之鍵視為未給)、每鍵只取一次, 未給(undefined、null)取預設
    //嚴格鍵(K3之例外: 寫入與刪除目標、決定資料口徑、決定刪除時機)先讀, 給了而無效即同步拋錯(V19, 不帶輸入值), 不改用預設; 讀嚴格鍵故opt給了而非一般物件或不可讀即拋'invalid opt: must be a readable object'(V4丙);
    //嚴格鍵皆先於任何寫入(建立資料夾、啟動transport worker、清理計時器)與一般鍵之警告; 一般鍵給了而非預期或讀取拋錯者視為未給而改用預設(K3), opt.debug為true時另警告(不含傳入之值, K9)
    //keys列全部業務鍵, 使其於opt.debug、opt.funLog之前讀取(V11); 新增opt之鍵須同時列入
    let rd = getOptReader('w-syslog WSyslog', opt, { keys: ['fdLog', 'timeZone', 'numKeep', 'interval', 'statsKeep', 'statsIgnoreEvents'] })

    //fdLog, log檔寫入之資料夾, 亦為cleanLogs刪除舊檔之資料夾(寫入或刪除目標之路徑opt, 嚴格鍵): 給了而非原始字串、空字串、含NUL或讀取拋錯即拒, 訊息同wsemi chkPath
    let fdLog = rd.strict('fdLog', './_logs', isstr, 'a non-empty string')
    let msgFdLog = chkPath(fdLog, 'opt.fdLog')
    if (msgFdLog !== '') {
        throw new Error(msgFdLog)
    }

    //timeZone, 'Asia/Taipei', 決定切檔邊界與檔名之時區(決定資料口徑, 嚴格鍵): 改用系統時區會使紀錄落入另一時區之日期或小時檔, 故給了而無效即拒; 未給為null(系統時區)
    //須為有效IANA時區(R12), 否則於worker內RangeError而殺宿主, 故於此同步驗證
    let timeZone = rd.strict('timeZone', null, isTimeZone, `an IANA time zone name on this runtime, e.g. 'Asia/Taipei'`)

    //numKeepGiven, 保留log檔數量, 決定自動刪檔之時機(嚴格鍵): rd.strictInt讀取, 須為iseint判定之正整數(數字字串由rd.strictInt轉為數值, K4), 未給為null(依interval取預設)
    let numKeepGiven = rd.strictInt('numKeep', null, { min: 1 }, 'a positive integer')

    //interval, 分檔模式(一般鍵): 改用'day'只使分檔變粗, 紀錄仍落入其時間所屬之檔且不改變刪除之對象, 故依K3改用預設
    let interval = rd('interval', 'day', (v) => v === 'day' || v === 'hr', `one of 'day', 'hr'`, `'day'`)

    //numKeep, 未給時day模式為365、hr模式為365*24
    let numKeep = numKeepGiven
    if (numKeepGiven === null) {
        numKeep = (interval === 'day') ? 365 : 365 * 24
    }

    //statsKeep、statsIgnoreEvents, 本輪統計之設定(規則帳本R23), 一般鍵: 給了就檢測, 非預期之輸入與讀取拋錯視為未給而改用預設(K3), opt.debug為true時另警告(不含傳入之值)
    //statsKeep以rd.int讀取: iseint判定之有效整數(數字字串以cint轉為數值, K4), 0代表recent不保留內容; statsIgnoreEvents任一元素不合即整個視為未給(寧多計失敗, 不漏計), 以snapIgnoreEvents之副本使用(檢測之值即使用之值)
    let statsKeep = rd.int('statsKeep', STATS_KEEP_DEFAULT, { min: 0, max: STATS_KEEP_MAX }, `an integer from 0 to ${STATS_KEEP_MAX}`)
    let ignoreEvents = []
    rd('statsIgnoreEvents', [], (v) => {
        let r = snapIgnoreEvents(v)
        if (r === null) {
            return false
        }
        ignoreEvents = r //取檢測時之副本, 不再讀呼叫端之陣列
        return true
    }, `an array of at most ${STATS_IGNORE_MAX} non-empty strings`, 'an empty array')
    let ignoreSet = new Set(ignoreEvents)

    //pino須為node版(規則帳本R5): 打包時須把pino列external, 瀏覽器版pino無transport
    if (!isfun(pino.transport)) {
        throw new Error('w-syslog: pino.transport is not a function, pino seems to be bundled as its browser build; list "pino" in external when bundling')
    }

    //fdLogAbs, fdLog於建立時解析為絕對路徑一次, 主緒cleanLogs與formatter共用, 不隨呼叫端之後之chdir改變(R17)
    let fdLogAbs = path.resolve(fdLog)

    //fdLog須可建立, 不可建立則同步拋錯(R8、R12); 訊息不帶路徑(V20), 只帶系統錯誤碼(msgCreateFail)
    //資料夾判定以isFolder(跟隨連結, R14)為準, 連結已存在時fsCreateFolder雖回error仍視為可用
    let rCreate = fsCreateFolder(fdLogAbs)
    if (!isFolder(fdLogAbs)) {
        throw new Error(msgCreateFail(fdLogAbs, rCreate))
    }

    //fpTarget, transport worker目標, 解析不到時同步拋錯(R4)
    let fpTarget = getFpFormatter()

    //行程結束之旗標須先於pino之退出掛勾(R25)
    markExit()

    //bornExiting, 本實例是否建立於行程結束中('exit'掛勾內): 其pino退出掛勾不再執行, 紀錄不會寫出;
    //首個實例即建立於'exit'掛勾內時, 上列監聽器不及執行, 故另看process._exiting
    let bornExiting = exiting || process._exiting === true

    //sabFail, formatter寫檔失敗之共享記憶體, 供行程結束時同步讀取(R25)
    let sabFail = new SharedArrayBuffer(FAIL_SAB_BYTES)

    // 建立 logger，使用自訂 transport
    let transport = pino.transport({
        targets: [
            {

                // fatal: 60
                // error: 50
                // warn: 40
                // info: 30
                // debug: 20
                // trace: 10
                level: 'info', //僅紀錄info(30)以上

                //給file URL(R13): pino對非file://之target以'file://'+字串相接未編碼, 路徑含%zz等即URIError
                target: pathToFileURL(fpTarget).href,

                options: {
                    interval,
                    fdLog: fdLogAbs,
                    timeZone,
                    sabFail,
                },

            },
        ]
    })

    //建立後即unref(R10): thread-stream 4.2.0於worker READY前大量寫入時ready可能永不成立, pino於ready時才unref, 行程將無法自然結束
    transport.unref()

    //結束時補發之'writeError'排在pino之退出掛勾之後(R25); 'ready'之本監聽器晚於pino者, 故其改掛之掛勾亦在前
    keepRelayLast()
    transport.once('ready', keepRelayLast)

    //寫檔失敗與transport錯誤之政策(R8): 不終止宿主, 轉發為ev之'writeError'事件(payload為Error)並記於stderr
    //不可用'error': 其為呼叫log.error()之等級事件(payload為{ args }), 一個事件名只能有一種來源與payload(R19)
    let dead = false
    let emitWriteError = (err) => {
        emitEv('writeError', err)
    }
    let onTransportError = (err) => {
        //transport致命錯誤(worker已結束), 之後不再寫入pino, 避免每筆log皆報錯
        dead = true
        console.error('w-syslog transport error:', err)
        emitWriteError(err)
    }
    let toWriteError = (info) => {
        let err = new Error(get(info, 'message', 'w-syslog formatter error'))
        //非字串者(含缺漏)為null, 須與src/formatter.mjs之report一致: 舊版formatter之回報與relayFail讀不出內容之後備未經該處正規化
        for (let k of ['code', 'syscall', 'path']) {
            let v = get(info, k)
            err[k] = isstr(v) ? v : null
        }
        return err
    }
    let nFailRecv = 0 //已收到之formatter回報數, 只計已記入共享記憶體者(帶text), 供與其次數比對
    let onFormatterError = (info) => {
        //formatter回報之寫檔錯誤: 帶text者由本緒寫stderr(同一次失敗只有一個出口, R25), 未帶者(舊版formatter、未能記入共享記憶體)worker已自行記錄
        let text = get(info, 'text')
        if (isestr(text)) {
            nFailRecv++
            process.stderr.write(text)
        }
        emitWriteError(toWriteError(info))
    }
    transport.on('error', onTransportError)
    transport.on(EVENT_FORMATTER_ERROR, onFormatterError)

    //行程結束時之可觀察性(R25、R8): pino於'exit'掛勾內同步呼叫transport之flushSync()與end(), 其後事件迴圈不再執行
    let noticed = false
    let noticeLoss = () => {
        if (!noticed) {
            noticed = true
            writeStderrSync(MSG_EXIT_LOSS)
        }
    }

    //relayFail, formatter已記於共享記憶體而主緒未收到之寫檔失敗, 逐次同步寫stderr並發'writeError'(與onFormatterError同一出口); 已收到者不重複
    let relayFail = () => {
        let n = Atomics.load(new Int32Array(sabFail, 0, 2), 0)
        if (n <= nFailRecv) {
            return
        }
        let infos = readFail(sabFail).filter((r) => r.i > nFailRecv)
        if (infos.length === 0) {
            infos = [{}] //讀不出內容時仍通報一次
        }
        else {
            n = infos[infos.length - 1].i //讀取期間可能又增加, 以所讀出者為準
        }
        let nOmit = n - nFailRecv - infos.length //共享記憶體只留最近數次
        nFailRecv = n
        if (nOmit > 0) {
            writeStderrSync(`w-syslog: ${nOmit} earlier formatter errors not shown`)
        }
        for (let info of infos) {
            let err = toWriteError(info)
            writeStderrSync(`w-syslog formatter error: ${err.message}`)
            if (relayDone) {
                emitWriteError(err)
            }
            else {
                relayQueue.push(() => emitWriteError(err))
            }
        }
    }

    //checkExit, errGiveUp為相依放棄寫出之錯誤(end()之writableErrored或flushSync()所拋); 已由'error'事件通報者(dead)不另印
    let checkExit = (errGiveUp) => {
        relayFail()
        if (errGiveUp && !dead) {
            noticeLoss()
        }
    }

    //只包本實例之兩個方法(相依之原函數照呼叫, 回傳值與拋錯不變), 非結束中不做任何事
    let flushSyncRaw = transport.flushSync
    transport.flushSync = function(...args) {
        try {
            return flushSyncRaw.apply(this, args)
        }
        catch (err) {
            if (exiting) {
                checkExit(err)
            }
            throw err
        }
    }
    let endRaw = transport.end
    transport.end = function(...args) {
        let r = endRaw.apply(this, args)
        if (exiting) {
            checkExit(this.writableErrored)
        }
        return r
    }

    //cleared, 已呼叫clear(R8規則四): 其後之log一律不寫出(寫入pino會使其非同步丟the worker has exited而終止宿主); 服務停止時仍可能有處理中之工作要寫log, 不視為須終止行程之誤用
    //首次以stderr一列與一次'writeError'告知, 其後不重複
    let cleared = false
    let noticedClear = false
    let noticeAfterClear = () => {
        if (!noticedClear) {
            noticedClear = true
            writeStderrSync(MSG_AFTER_CLEAR)
            emitWriteError(new Error(MSG_AFTER_CLEAR))
        }
    }

    //substWritten, 統計已取過將寫出之值之物件改交其out, 其餘原樣(R23規則三); subsCurr為寫入中之該筆之subs
    let subsCurr = []
    let substWritten = (v) => {
        let t = findSub(subsCurr, v)
        return t ? t.out : v
    }

    //log
    let log = pino({ serializers: { event: substWritten, msg: (v) => serializeMsg(v, substWritten) } }, transport)
    // console.log('log', log)

    //cleanCore, 依numKeep保留最新N個檔, 超出的最舊檔刪除; auto為是否為自動清理: 其執行中('delete'監聽器內)呼叫clear()者, 其餘檔案不再刪除(R20規則二)
    //讀刪一律用fdLogAbs(R17), 'delete'事件之fp維持path.join(原fdLog, fn)以相容
    //刪檔不用wsemi fsDeleteFileSafe: 其遇占用時之重試為同步等待, 會阻塞宿主主緒; 被占用者留待下次清理
    let cleanCore = (auto) => {
        try {
            if (!isFolder(fdLogAbs)) {
                return
            }
            //pattern, day模式為'YYYY-MM-DD.log', hr模式為'YYYY-MM-DDTHH.log'
            let pattern = (interval === 'hr')
                ? /^\d{4}-\d{2}-\d{2}T\d{2}\.log$/
                : /^\d{4}-\d{2}-\d{2}\.log$/
            let files = fs.readdirSync(fdLogAbs).filter((fn) => pattern.test(fn))
            //ISO日期格式字典序等同時間序, 排序後最舊在前
            files.sort()
            let nDel = files.length - numKeep
            if (nDel <= 0) {
                return
            }
            let toDelete = files.slice(0, nDel)
            for (let fn of toDelete) {
                if (auto && cleared) {
                    return
                }
                let fp = path.join(fdLog, fn)
                try {
                    fs.unlinkSync(path.join(fdLogAbs, fn))
                    emitEv('delete', { fp, fn })
                }
                catch (err) {
                    //容忍其他process同時刪除或檔案被佔用之情況
                }
            }
        }
        catch (err) {
            console.error('WSyslog cleanLogs error:', err)
        }
    }
    let cleanLogs = () => cleanCore(false) //手動清理, 不受clear()限制
    let cleanAuto = () => cleanCore(true)

    //首次清理延後到WSyslog()回傳之後的下一個事件迴圈輪次(R20), 使建立後立即掛上之'delete'監聽器能收到首批事件
    //用setImmediate: 晚於本輪同步碼與其後全部microtask(含await已完成之Promise), 同步或經此類await掛上之監聽器皆來得及;
    //process.nextTick/queueMicrotask會先於await之後續執行而錯過, setTimeout(0)有最小延遲且與I/O、setImmediate之先後不定
    //不unref: 建立後即結束之短命腳本仍會清理一次, Immediate只撐到下一輪不使行程懸置; clear()時取消(stopAutoClean)
    let tFirst = setImmediate(() => {
        tFirst = null
        cleanAuto()
    })

    //之後每小時清理一次, 足以跟上day/hr切檔節奏
    let t = setInterval(cleanAuto, 60 * 60 * 1000)
    //unref不阻塞process結束
    t.unref()

    //stopAutoClean, 停止全部自動清理(尚未執行之首次清理與每小時清理), 由clear()呼叫時同步執行,
    //之後不再自動刪檔或發'delete'事件, 亦不留懸置之計時器(R20); 手動cleanLogs()不受限
    let stopAutoClean = () => {
        if (tFirst !== null) {
            clearImmediate(tFirst)
            tFirst = null
        }
        clearInterval(t)
    }

    //clear, 顯式關閉: 停止自動清理(呼叫時即停) -> 寫出殘餘log -> 結束transport worker, 附逾時保險保證必定resolve
    //自呼叫clear起, log方法不再寫出(R8規則四、R21)
    let pm = null
    let clear = (optClear = {}) => {
        if (pm !== null) {
            return pm //冪等
        }
        pm = genPm() //先於讀取opt: 其存取器或funLog內再呼叫clear()者亦得同一Promise, 不重複收尾(R9)
        cleared = true
        stopAutoClean() //呼叫時即停止自動清理, 延後中之首次清理一併取消(R20)
        //timeLimit, 逾時保險毫秒(一般鍵), 經wsemi getOptReader讀取(V4、V11; 規則帳本R24): clear之opt須為一般物件、只讀自有屬性、每鍵只取一次; iseint判定之整數1~CLEAR_TIME_LIMIT_MAX(數字字串以cint轉為數值, K4),
        //非預期(含超出範圍)與讀取拋錯視為未給而改用預設(K3), clear之opt.debug為true時另警告(不含傳入之值); clear無嚴格鍵, 其opt非一般物件時視為未給而不拋錯
        let rdc = getOptReader('w-syslog clear', optClear, { keys: ['timeLimit'] })
        let timeLimit = rdc.int('timeLimit', CLEAR_TIME_LIMIT_DEFAULT, { min: 1, max: CLEAR_TIME_LIMIT_MAX }, `an integer from 1 to ${CLEAR_TIME_LIMIT_MAX}`)
        let done = false
        let fin = () => {
            if (!done) {
                done = true
                pm.resolve() //主緒之'error'監聽不移除: 逾時分支terminate後, transport之'error'可能晚於此才發出(R11)
            }
        }
        let tt = setTimeout(() => {
            console.error('w-syslog clear: timeout, worker terminated, some logs may be lost')
            try {
                transport.worker.terminate() //保險: 逾時直接終結worker, 主緒之'error'監聽此時仍在(R11)
            }
            catch (err) {}
            fin()
        }, timeLimit)
        try {
            //worker已亡或transport已關閉時'close'事件可能已發過, 直接收尾避免空等逾時
            if (transport.closed || transport.destroyed) {
                clearTimeout(tt)
                fin()
                return pm
            }
            //不經log.flush(cb)(R9): flush(cb)須等transport之ready, 而thread-stream 4.2.0於worker READY前大量寫入時ready可能永不成立; end()不依賴ready且內含flushSync
            //'close'事件於worker真正退出(MessagePort釋放)後才發出, 等'finish'不足以保證
            transport.once('close', () => {
                clearTimeout(tt)
                fin()
            })
            transport.end()
        }
        catch (err) {
            clearTimeout(tt)
            fin()
        }
        return pm
    }

    //stats, 本輪統計(規則帳本R23): 只存於記憶體, 與寫檔無關; 由wrap於emit與寫入pino之前記錄, 其拋錯於內部隔離, 不影響寫log
    //count為各等級方法之呼叫次數(含pino預設即濾除之debug、trace與dead之後不寫出者); errorCount為fatal與error之次數, 不含statsIgnoreEvents所列event(以原event全字串比對);
    //errorByEvent含所列者, event先遮憑證再截斷; recent只含fatal/error且不含所列者, 至多statsKeep則
    let stats = null
    let resetStats = () => {
        stats = {
            startTime: Date.now(),
            count: { fatal: 0, error: 0, warn: 0, info: 0, debug: 0, trace: 0 },
            errorCount: 0,
            errorByEvent: new Map(),
            recent: [],
        }
    }
    resetStats()
    //回傳pickEventMsg之subs(非fatal/error者為空陣列), 供寫入pino時取用
    let recordStats = (level, args) => {
        let subs = []
        try {
            let s = stats
            s.count[level]++
            if (level !== 'fatal' && level !== 'error') {
                return subs
            }
            let r = pickEventMsg(args)
            let { event, msg } = r
            subs = r.subs
            if (!ignoreSet.has(event)) {
                s.errorCount++ //先於遮罩與截斷, 其後之任何失敗皆不使本輪錯誤漏計
            }
            let evText = maskText(event, STATS_EVENT_MAX)
            //依event計數, 不同event過多者併入'(other)', 使記憶體有界
            let key = (s.errorByEvent.has(evText) || s.errorByEvent.size < STATS_EVENTS_MAX) ? evText : STATS_EVENT_OTHER
            s.errorByEvent.set(key, (s.errorByEvent.get(key) || 0) + 1)
            if (ignoreSet.has(event) || statsKeep <= 0) {
                return subs
            }
            s.recent.push({ level, event: evText, msg: maskText(msg, STATS_MSG_MAX), time: Date.now() })
            if (s.recent.length > statsKeep) {
                s.recent.shift()
            }
        }
        catch (err) {
            //容忍統計內部錯誤, 避免影響pino寫log
        }
        return subs
    }

    //getStats, 回傳目前統計之快照(新物件, 修改不影響內部)
    let getStats = () => {
        let s = stats
        return {
            startTime: s.startTime,
            count: { ...s.count },
            errorCount: s.errorCount,
            errorByEvent: Object.fromEntries(s.errorByEvent),
            recent: s.recent.map((r) => ({ ...r })),
        }
    }

    //wrap, 包裝pino各等級method, 於寫log前先觸發'log'事件, 使外部可監聽進行console輸出或轉送其他記錄器
    // fatal: 60
    // error: 50
    // warn: 40
    // info: 30
    // debug: 20
    // trace: 10
    let wrap = (level) => {
        let fn = log[level].bind(log)
        return (...args) => {
            let subs = recordStats(level, args) //本輪統計(R23), 先於emit與寫入pino, 內部不拋錯
            emitEv(level, { args }) //監聽者之錯誤不外拋(R19), 不影響pino寫log
            if (dead) {
                return //transport已致命出錯(已轉發為'writeError'事件), 不再寫入pino(R8)
            }
            if (cleared) {
                if (log.isLevelEnabled(level)) {
                    noticeAfterClear()
                }
                return
            }
            if ((bornExiting || (exiting && transport.writableEnded)) && log.isLevelEnabled(level)) {
                noticeLoss() //行程結束中且transport已收尾(或本實例建立於結束中), 本筆不會寫出而相依之錯誤永不發出(R25)
            }
            let subsPrev = subsCurr //寫入期間使用端之碼(巢狀之toJSON)可能再呼叫log方法, 故須還原
            subsCurr = subs
            try {
                fn(...args)
            }
            finally {
                subsCurr = subsPrev
            }
        }
    }
    ev.fatal = wrap('fatal')
    ev.error = wrap('error')
    ev.warn = wrap('warn')
    ev.info = wrap('info')
    ev.debug = wrap('debug')
    ev.trace = wrap('trace')
    ev.cleanLogs = cleanLogs
    ev.clear = clear
    ev.getStats = getStats
    ev.resetStats = resetStats

    return ev
}


export default WSyslog
