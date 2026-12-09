import fs from 'fs'
import path from 'path'
import { Writable } from 'stream'
import { isMainThread, parentPort, workerData } from 'worker_threads'
import get from 'lodash-es/get.js'
import isestr from 'wsemi/src/isestr.mjs'
import strleft from 'wsemi/src/strleft.mjs'
import fsCreateFolder from 'wsemi/src/fsCreateFolder.mjs'
import datems2str from 'wsemi/src/datems2str.mjs'
import datems2strTZ from 'wsemi/src/datems2strTZ.mjs'
import getErrorMessage from 'wsemi/src/getErrorMessage.mjs'


//EVENT_FORMATTER_ERROR, 經thread-stream之EVENT協定(其README〈Emit events〉)回報主緒之事件名, 須與src/WSyslog.mjs一致(規則帳本R6、R8)
let EVENT_FORMATTER_ERROR = 'wsyslogFormatterError'


//inThreadStream, 是否於thread-stream之worker內(其workerData帶$context.threadStreamVersion), 僅此時才經parentPort回報
let inThreadStream = !isMainThread && parentPort !== null && !!get(workerData, 'workerData.$context.threadStreamVersion')


//寫檔失敗之共享記憶體(opt.sabFail, 由主緒給之SharedArrayBuffer; 格式須與src/WSyslog.mjs一致, 屬跨版契約R6只增不改):
//Int32[0]為失敗次數, Int32[1]為JSON位元組數, 第FAIL_SAB_HEAD位元組起為JSON陣列: 最近FAIL_KEEP次失敗之{ i, message, code, syscall, path }, i為第幾次(自1起)
//主緒於行程結束時(事件迴圈不再執行, 下列postMessage永不送達)同步讀取(R25)
let FAIL_SAB_HEAD = 8
let FAIL_KEEP = 8
let FAIL_TEXT_MAX = 500 //各字串欄位至多保留字元數, 使JSON容於共享記憶體


//recordFail, hist為本串流之失敗紀錄; 先寫內容後加次數, 使讀到新次數者讀得到內容; 回傳是否已記入, 未給sabFail(舊版主緒、直接呼叫formatter)時不記; 永不拋錯
let recordFail = (sabFail, hist, info) => {
    try {
        if (!(sabFail instanceof SharedArrayBuffer)) {
            return false
        }
        let ia = new Int32Array(sabFail, 0, 2)
        let t = { i: Atomics.load(ia, 0) + 1 }
        for (let [k, v] of Object.entries(info)) {
            t[k] = isestr(v) ? v.slice(0, FAIL_TEXT_MAX) : v
        }
        hist.push(t)
        if (hist.length > FAIL_KEEP) {
            hist.shift()
        }
        let n = Buffer.from(sabFail, FAIL_SAB_HEAD).write(JSON.stringify(hist), 'utf8')
        Atomics.store(ia, 1, n)
        Atomics.add(ia, 0, 1)
        return true
    }
    catch (e) {
        return false
    }
}


//textErr, console.error('w-syslog formatter error:', err)所印之文字(用全域console.Console而不引用util: 打包設定之external不含它)
let textErr = (err) => {
    let s = ''
    let sink = new Writable({
        write(chunk, encoding, callback) {
            s += chunk
            callback()
        }
    })
    new console.Console({ stdout: sink, stderr: sink }).error('w-syslog formatter error:', err)
    return s
}


//report, 寫檔錯誤只記錄並回報, 不拋(規則帳本R8): 記於共享記憶體, 於thread-stream之worker內再回報主緒, 由WSyslog轉發為'writeError'事件
//同一次失敗之stderr只有一個出口(R25): 已記入共享記憶體且已回報主緒者附text由主緒寫出(收到回報時, 或未收到即結束時依共享記憶體), 其餘由本模組寫出
//(worker之console.error經主緒轉送, 與回報各自送達: 兩者皆印時, 緊接結束者可能同一失敗印兩行)
let report = (err, sabFail, hist) => {
    let byMain = false
    try {
        let info = {
            message: getErrorMessage(err),
            code: get(err, 'code', null),
            syscall: get(err, 'syscall', null),
            path: get(err, 'path', null),
        }
        let recorded = recordFail(sabFail, hist, info) //先於postMessage, 主緒收到之事件數不超過共享記憶體之次數
        if (inThreadStream) {
            parentPort.postMessage({
                code: 'EVENT',
                name: EVENT_FORMATTER_ERROR,
                args: [recorded ? { ...info, text: textErr(err) } : info],
            })
            byMain = recorded
        }
    }
    catch (e) {}
    if (!byMain) {
        console.error('w-syslog formatter error:', err)
    }
}


async function formatter(opt) {
    //opt為各targets的options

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

    //timeZone, IANA時區字串如'Asia/Taipei', 為null時使用系統時區
    let timeZone = get(opt, 'timeZone', null)

    //sabFail, 寫檔失敗之共享記憶體(見recordFail)
    let sabFail = get(opt, 'sabFail', null)

    //建立logs資料夾, 已存在則視為成功, 不存在則自動建立
    fsCreateFolder(fdLog)

    let streamCurr = null
    let keyCurr = ''

    //reportOnce, 同一內層串流之失敗只回報一次: 其錯誤由寫入回呼(或結束回呼)與'error'事件兩處到達, 毀損後尚未重開檔前之後續寫入亦各帶錯誤
    let reported = new WeakSet()
    let histFail = []
    let reportOnce = (s, err) => {
        if (reported.has(s)) {
            return
        }
        reported.add(s)
        report(err, sabFail, histFail)
    }

    let getTimeKey = () => {
        //依timeZone決定時區基準, 確保跨機器切檔邊界與檔名一致
        //wsemi datems2strTZ/datems2str由時刻取牆鐘欄位與偏移(指定時區用Intl, 系統時區用內建Date之本地欄位), 兩者皆不經系統時區解析牆鐘字串(R12): 系統時區有夏令時間而timeZone相異時, 目標牆鐘落於系統夏令空窗之那一小時亦不偏移
        let ms = Date.now()
        let t = isestr(timeZone) ? datems2strTZ(ms, timeZone) : datems2str(ms)
        if (t === '') {
            //時區無效(主緒已於WSyslog()驗證, 此為formatter被直接以無效值呼叫時之防線), 不可以空鍵建出'.log'
            throw new Error('w-syslog formatter: invalid timeZone')
        }
        if (interval === 'hr') {
            // return d.toISOString().slice(0, 13).replace(/:/g, '-') //例如2025-07-06T14
            t = strleft(t, 13)
            return t
        }
        // return d.toISOString().slice(0, 10) //例如2025-07-06
        t = strleft(t, 10)
        return t
    }

    let getFilePath = (timeKey) => {
        let fn = `${timeKey}.log`
        return path.join(fdLog, fn)
    }

    let switchFileIfNeeded = () => {
        let keyNew = getTimeKey()
        if (keyNew !== keyCurr) {
            keyCurr = keyNew
            let filePath = getFilePath(keyNew)
            if (streamCurr && !streamCurr.destroyed) streamCurr.end()
            //切檔時確保資料夾存在, 執行中被刪後可自動重建(規則帳本R8)
            fsCreateFolder(fdLog)
            let s = fs.createWriteStream(filePath, { flags: 'a' })
            //內層串流錯誤只記錄並回報, 不拋, 並令下次寫入重開檔(R8)
            s.on('error', (err) => {
                reportOnce(s, err)
                if (streamCurr === s) {
                    keyCurr = ''
                }
            })
            streamCurr = s
        }
    }

    // 初始建立檔案
    switchFileIfNeeded()

    let stream = new Writable({
        write(chunk, encoding, callback) {
            try {

                //switchFileIfNeeded
                switchFileIfNeeded()

                //str, 須偵測Buffer轉字串
                let str = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)

                //write, 內層錯誤於此回呼即回報(R8): 內層'error'事件晚於本回呼(須待fd關閉), 收尾可早於它而使worker結束、事件永不發出;
                //錯誤不回傳給外層, 以免外層串流被destroy而worker隨之結束
                let s = streamCurr
                s.write(str, (err) => {
                    if (err) {
                        reportOnce(s, err)
                    }
                    callback()
                })

            }
            catch (err) {
                callback(err)
            }
        },
        final(callback) {
            //顯式關閉時將當前fs write stream flush並關閉, 確保worker退出前資料落盤且fd釋放
            //內層已destroyed/errored時不可再end, 否則ERR_STREAM_DESTROYED經thread-stream升級為主緒錯誤(R15)
            let s = streamCurr
            if (s && !s.destroyed && !s.errored) {
                //結束時才失敗者(如開檔失敗而無任何寫入)同於寫入回呼處理: 回報, 不傳給外層
                s.end((err) => {
                    if (err) {
                        reportOnce(s, err)
                    }
                    callback()
                })
            }
            else {
                callback()
            }
        }
    })

    //error
    stream.on('error', (err) => {
        console.error('formatter error', err)
    })

    return stream
}


export default formatter
