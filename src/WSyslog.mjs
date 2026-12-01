import path from 'path'
import fs from 'fs'
import { fileURLToPath, pathToFileURL } from 'url'
import get from 'lodash-es/get.js'
import evem from 'wsemi/src/evem.mjs'
import genPm from 'wsemi/src/genPm.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import ispint from 'wsemi/src/ispint.mjs'
import cint from 'wsemi/src/cint.mjs'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import maskDiagText from 'wsemi/src/maskDiagText.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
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


//isFolder, 資料夾判定須跟隨junction/symlink(規則帳本R14), wsemi之fsIsFolder以lstat判定, 連結回false
let isFolder = (fd) => {
    try {
        return fs.statSync(fd).isDirectory()
    }
    catch (err) {
        return false
    }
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


//toText, 轉字串: 字串原樣; 數字/布林/bigint轉字串; Error取message; 其餘(物件、函數、symbol、undefined、null)為''; 永不拋錯
let toText = (v) => {
    try {
        if (typeof v === 'string') {
            return v
        }
        if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') {
            return String(v)
        }
        if (v instanceof Error) {
            return typeof v.message === 'string' ? v.message : ''
        }
    }
    catch (err) {}
    return ''
}


//maskText, 輸出通道(getStats)之文字: 先經wsemi maskDiagText遮憑證(診斷輸出與遮罩D3, 只遮憑證)再截斷至n字元, 避免截斷點留下殘缺之憑證; maskDiagText自身有長度上限且永不拋錯(失敗回'***')
let maskText = (s, n) => {
    return cutText(toText(maskDiagText(s, [])), n)
}


//pickEventMsg, 自log方法之引數取event與msg(未遮罩未截斷之原字串), 對應pino實際寫出之msg(呼叫形式: (obj, msg?)、(err, msg?)、(str|num|bool)、(null|undefined, msg)):
//第2引數非undefined者即msg(含''; 非文字者為''), 否則物件取obj.msg(非undefined者, 含''、null)、無則取obj.err.message, Error取其message; event取obj.event(須為字串, 否則為'');
//msg一律轉為字串(toText); 不還原pino之printf式插值(%s等); 讀取拋錯(存取器、已撤銷之Proxy)之欄位視為空字串; 永不拋錯
let pickEventMsg = (args) => {
    let event = ''
    let msg = ''
    let safe = (fn) => {
        try {
            return fn()
        }
        catch (err) {
            return undefined
        }
    }
    try {
        let a0 = args[0]
        let a1 = args[1]
        if (typeof a0 === 'object' && a0 !== null) {
            if (safe(() => a0 instanceof Error) === true) {
                msg = (a1 !== undefined) ? toText(a1) : toText(safe(() => a0.message))
            }
            else {
                let e = safe(() => a0.event)
                if (typeof e === 'string') {
                    event = e
                }
                if (a1 !== undefined) {
                    msg = toText(a1)
                }
                else {
                    let m = safe(() => a0.msg)
                    msg = (m !== undefined) ? toText(m) : toText(safe(() => a0.err.message))
                }
            }
        }
        else if (a0 === null || a0 === undefined) {
            msg = toText(a1)
        }
        else {
            msg = toText(a0)
        }
    }
    catch (err) {
        //永不拋錯, 取不到者維持空字串
    }
    return { event, msg }
}


//snapIgnoreEvents, opt.statsIgnoreEvents之檢測與快照: 須為至多STATS_IGNORE_MAX項之陣列且每項皆為非空字串(稀疏陣列之空洞亦不合), 通過者回其副本, 否則回null; 逐項只讀一次, 檢測之值即使用之值
let snapIgnoreEvents = (v) => {
    if (!Array.isArray(v) || v.length > STATS_IGNORE_MAX) {
        return null
    }
    let r = []
    for (let i = 0; i < v.length; i++) {
        let e = v[i]
        if (typeof e !== 'string' || e === '') {
            return null
        }
        r.push(e)
    }
    return r
}


/**
 * 輸出log
 *
 * @class
 * @param {Object} [opt={}] 輸入設定物件，預設{}
 * @param {String} [opt.fdLog='./_logs'] 輸入儲存log資料夾字串，預設'./_logs'
 * @param {String} [opt.interval='day'] 輸入儲存log時分檔模式字串，可選'day'、'hr'，分別代表每日或每時分檔，預設'day'
 * @param {String} [opt.timeZone=null] 輸入時區字串（IANA格式如'Asia/Taipei'、'UTC'），用於決定切檔邊界與檔名，預設null代表使用系統時區
 * @param {Number} [opt.numKeep] 輸入保留log檔案數量整數，超出最舊檔將被自動刪除，預設於day模式為365、hr模式為365*24（約等同保留一年）
 * @param {Number|String} [opt.statsKeep=3] 輸入本輪統計之getStats().recent至多保留最近幾則fatal/error級紀錄，有效整數（0～1000，數字字串轉換後使用），0代表不保留紀錄內容（各計數仍統計），給了而非預期者視為未給、改用預設，預設3
 * @param {Array} [opt.statsIgnoreEvents=[]] 輸入不計入本輪失敗之event名稱陣列（元素須為非空字串，至多100個，與紀錄之event全字串比對），fatal/error級紀錄之event在此陣列內者仍計入count與errorByEvent，但不計入errorCount、不進入recent，給了而非預期者（含任一元素不合）視為未給、改用預設，預設[]
 * @param {Boolean} [opt.debug=false] 輸入是否於opt.statsKeep、opt.statsIgnoreEvents非預期或讀取拋錯而改用預設時輸出警告布林值，須恰為true才生效，預設false；警告只含鍵名與預設，不含傳入之值，出口為opt.funLog（函數，未給則console.warn）；opt.statsKeep、opt.statsIgnoreEvents、opt.debug、opt.funLog只於opt為一般物件（原型為Object.prototype或null）時讀其自有屬性且每鍵只讀一次，繼承之鍵或opt非一般物件時視為未給
 * @param {Function} [opt.funLog=null] 輸入警告輸出函數，僅opt.debug為true時才讀，預設null
 * @returns {Object} 回傳log物件，提供fatal、error、warn、info、debug、trace紀錄函數，cleanLogs手動清理函數，及clear顯式關閉函數（回傳Promise，將殘餘log寫出後結束transport worker並停止清理計時器，附逾時保險預設60000ms可由opt.timeLimit調整，逾時時直接終止worker、可能遺失尚未寫出之log並記於stderr，冪等；clear之後不可再呼叫任何log方法：clear進行中（尚未resolve）呼叫者不會寫出並觸發'writeError'事件，clear完成後呼叫者宿主會因worker已結束而拋錯）。log物件為事件物件：呼叫各等級紀錄函數時觸發同名事件（payload為{ args }），cleanLogs刪檔時觸發'delete'事件（payload為{ fp, fn }）；建立時之首次清理於WSyslog回傳後之下一個事件迴圈輪次執行，建立後立即掛上之監聽器可收到其事件，於此之前即呼叫clear者不執行首次清理；clear被呼叫後即停止自動清理（手動cleanLogs不受限）；寫檔失敗或transport出錯時不終止宿主，改觸發'writeError'事件（payload為Error物件；無人監聽時不拋）並記於stderr；'error'事件只代表呼叫error函數，不承載寫檔失敗。opt.fdLog不可建立、opt.timeZone無效、formatter解析不到、或pino被以瀏覽器版打包時，WSyslog同步拋錯。log物件另提供getStats與resetStats兩個本輪統計函數（只存於記憶體、與寫檔無關，不改變寫出之內容與事件，clear之後仍可呼叫）：getStats()回傳快照物件{ startTime, count, errorCount, errorByEvent, recent }——startTime為建立或最近一次resetStats之時間（毫秒時間戳），count為fatal、error、warn、info、debug、trace各等級方法之呼叫次數（含pino預設即濾除而不寫出之debug、trace，亦含transport出錯後不再寫出者），errorCount為fatal與error之次數（不含opt.statsIgnoreEvents所列event，即「本輪有無錯誤」之判準），errorByEvent為fatal與error依event之次數（含statsIgnoreEvents所列者；無event者之鍵為空字串，不同event至多100個，超出者併入'(other)'），recent為最近opt.statsKeep則fatal/error級紀錄（不含statsIgnoreEvents所列）之陣列，由舊至新，每則為{ level, event, msg, time }（msg為pino實際寫出之msg轉為字串、不還原%s插值，msg與event皆經wsemi maskDiagText遮憑證，msg至多200字元、event至多100字元；time為毫秒時間戳）；resetStats()將全部統計歸零並重設startTime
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
 * await log.clear() //顯式關閉, flush殘餘log並終止transport worker, 之後不可再呼叫log方法
 *
 * let vpfs = w.fsTreeFolder('./_logs', { levelLimit: 1 }) //log檔皆直接位於fdLog下, 只列第1層
 * // console.log('vpfs', vpfs)
 *
 * let fp = _.get(vpfs, `0.path`, '')
 *
 * let jj = fs.readFileSync(fp, 'utf8')
 * console.log(jj)
 * // {"level":30,"time":1751780174415,"pid":24144,"hostname":"DESKTOP-6R7USAO","event":"runner","msg":"start"}
 * // {"level":40,"time":1751780174415,"pid":24144,"hostname":"DESKTOP-6R7USAO","event":"monitor-memory","msg":"usage-high"}
 * // {"level":50,"time":1751780174415,"pid":24144,"hostname":"DESKTOP-6R7USAO","event":"crash","msg":"db connection","code":500}
 *
 */
function WSyslog(opt = {}) {

    //ev
    let ev = evem()

    //timeZone, 'Asia/Taipei'
    let timeZone = get(opt, 'timeZone', null)

    //fdLog
    let fdLog = get(opt, 'fdLog')
    if (!isestr(fdLog)) {
        fdLog = './_logs'
    }

    //interval
    let interval = get(opt, 'interval')
    if (interval !== 'day' && interval !== 'hr') {
        interval = 'day'
    }

    //numKeep
    let numKeep = get(opt, 'numKeep')
    if (!ispint(numKeep)) {
        if (interval === 'day') {
            numKeep = 365
        }
        else {
            numKeep = 365 * 24
        }
    }
    numKeep = cint(numKeep)

    //statsKeep、statsIgnoreEvents, 本輪統計之設定(規則帳本R23), 經wsemi getOptReader讀取(opt須為一般物件、只讀自有屬性、每鍵只取一次, V4、V11): 給了就檢測, 非預期之輸入與讀取拋錯視為未給而改用預設(輸入參數之檢測機制K3), opt.debug為true時另警告(不含傳入之值)
    //statsKeep以rd.int讀取: iseint判定之有效整數(數字字串以cint轉為數值, K4), 0代表recent不保留內容; statsIgnoreEvents任一元素不合即整個視為未給(寧多計失敗, 不漏計), 以snapIgnoreEvents之副本使用(檢測之值即使用之值)
    let rd = getOptReader('w-syslog WSyslog', opt)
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
    if (typeof pino.transport !== 'function') {
        throw new Error('w-syslog: pino.transport is not a function, pino seems to be bundled as its browser build; list "pino" in external when bundling')
    }

    //timeZone須為有效IANA時區(R12), 否則於worker內RangeError, 於此同步拋錯
    if (isestr(timeZone)) {
        try {
            Intl.DateTimeFormat('en-US', { timeZone })
        }
        catch (err) {
            throw new Error(`w-syslog: invalid timeZone[${timeZone}]`)
        }
    }

    //fdLogAbs, fdLog於建立時解析為絕對路徑一次, 主緒cleanLogs與formatter共用, 不隨呼叫端之後之chdir改變(R17)
    let fdLogAbs = path.resolve(fdLog)

    //fdLog須可建立, 不可建立則同步拋錯(R8、R12)
    fsCreateFolder(fdLogAbs)
    if (!isFolder(fdLogAbs)) {
        throw new Error(`w-syslog: can not create fdLog[${fdLog}]`)
    }

    //fpTarget, transport worker目標, 解析不到時同步拋錯(R4)
    let fpTarget = getFpFormatter()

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
                },

            },
        ]
    })

    //建立後即unref(R10): thread-stream 4.2.0於worker READY前大量寫入時ready可能永不成立, pino於ready時才unref, 行程將無法自然結束
    transport.unref()

    //寫檔失敗與transport錯誤之政策(R8): 不終止宿主, 轉發為ev之'writeError'事件(payload為Error)並記於stderr
    //不可用'error': 其為呼叫log.error()之等級事件(payload為{ args }), 一個事件名只能有一種來源與payload(R19)
    let dead = false
    let emitWriteError = (err) => {
        try {
            ev.emit('writeError', err)
        }
        catch (e) {
            //容忍listener內部錯誤
        }
    }
    let onTransportError = (err) => {
        //transport致命錯誤(worker已結束), 之後不再寫入pino, 避免每筆log皆報錯
        dead = true
        console.error('w-syslog transport error:', err)
        emitWriteError(err)
    }
    let onFormatterError = (info) => {
        //formatter回報之寫檔錯誤, stderr已由worker記錄
        let err = new Error(get(info, 'message', 'w-syslog formatter error'))
        err.code = get(info, 'code')
        err.syscall = get(info, 'syscall')
        err.path = get(info, 'path')
        emitWriteError(err)
    }
    transport.on('error', onTransportError)
    transport.on(EVENT_FORMATTER_ERROR, onFormatterError)

    //detach, 移除主緒監聽, 使clear後再寫log維持終止宿主(R8規則四, clear之後不可再呼叫log方法)
    let detach = () => {
        transport.off('error', onTransportError)
        transport.off(EVENT_FORMATTER_ERROR, onFormatterError)
    }

    //log
    let log = pino(transport)
    // console.log('log', log)

    //cleanLogs, 依numKeep保留最新N個檔, 超出的最舊檔刪除
    //讀刪一律用fdLogAbs(R17), 'delete'事件之fp維持path.join(原fdLog, fn)以相容
    let cleanLogs = () => {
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
                let fp = path.join(fdLog, fn)
                try {
                    fs.unlinkSync(path.join(fdLogAbs, fn))
                    ev.emit('delete', { fp, fn })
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

    //首次清理延後到WSyslog()回傳之後的下一個事件迴圈輪次(R20), 使建立後立即掛上之'delete'監聽器能收到首批事件
    //用setImmediate: 晚於本輪同步碼與其後全部microtask(含await已完成之Promise), 同步或經此類await掛上之監聽器皆來得及;
    //process.nextTick/queueMicrotask會先於await之後續執行而錯過, setTimeout(0)有最小延遲且與I/O、setImmediate之先後不定
    //不unref: 建立後即結束之短命腳本仍會清理一次, Immediate只撐到下一輪不使行程懸置; clear()時取消(stopAutoClean)
    let tFirst = setImmediate(() => {
        tFirst = null
        cleanLogs()
    })

    //之後每小時清理一次, 足以跟上day/hr切檔節奏
    let t = setInterval(cleanLogs, 60 * 60 * 1000)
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
    //clear之後不可再呼叫任何log方法: clear進行中呼叫者不寫出且觸發'writeError'(thread-stream報the worker is ending),
    //clear完成後呼叫者因主緒監聽已移除, pino會非同步丟the worker has exited而終止宿主(R21)
    let pm = null
    let clear = (optClear = {}) => {
        if (pm !== null) {
            return pm //冪等
        }
        stopAutoClean() //呼叫時即停止自動清理, 延後中之首次清理一併取消(R20)
        let timeLimit = get(optClear, 'timeLimit')
        if (!ispint(timeLimit)) {
            timeLimit = 60 * 1000
        }
        pm = genPm()
        let done = false
        let fin = () => {
            if (!done) {
                done = true
                //移除主緒監聽須待transport已close且再隔一個setImmediate: 逾時分支terminate後之'error'仍須被接住(R11),
                //thread-stream之destroy以setImmediate排'error', 但'close'可能經promise(microtask)先發出
                if (transport.closed) {
                    setImmediate(detach)
                }
                else {
                    transport.once('close', () => {
                        setImmediate(detach)
                    })
                }
                pm.resolve()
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
    let recordStats = (level, args) => {
        try {
            let s = stats
            s.count[level]++
            if (level !== 'fatal' && level !== 'error') {
                return
            }
            let { event, msg } = pickEventMsg(args)
            if (!ignoreSet.has(event)) {
                s.errorCount++ //先於遮罩與截斷, 其後之任何失敗皆不使本輪錯誤漏計
            }
            let evText = maskText(event, STATS_EVENT_MAX)
            //依event計數, 不同event過多者併入'(other)', 使記憶體有界
            let key = (s.errorByEvent.has(evText) || s.errorByEvent.size < STATS_EVENTS_MAX) ? evText : STATS_EVENT_OTHER
            s.errorByEvent.set(key, (s.errorByEvent.get(key) || 0) + 1)
            if (ignoreSet.has(event) || statsKeep <= 0) {
                return
            }
            s.recent.push({ level, event: evText, msg: maskText(msg, STATS_MSG_MAX), time: Date.now() })
            if (s.recent.length > statsKeep) {
                s.recent.shift()
            }
        }
        catch (err) {
            //容忍統計內部錯誤, 避免影響pino寫log
        }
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
            recordStats(level, args) //本輪統計(R23), 先於emit與寫入pino, 內部不拋錯
            try {
                ev.emit(level, { args })
            }
            catch (err) {
                //容忍listener內部錯誤, 避免影響pino寫log
            }
            if (dead) {
                return //transport已致命出錯(已轉發為'writeError'事件), 不再寫入pino(R8)
            }
            fn(...args)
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
