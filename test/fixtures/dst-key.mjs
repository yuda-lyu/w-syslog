import fs from 'fs'
import path from 'path'
import { Writable } from 'stream'
import { pathToFileURL } from 'url'


//子程序fixture: 於假時鐘下以formatter產生日期鍵(log檔名), 供多時區(父程序以env.TZ指定系統時區)驗證日期鍵(規則帳本R12)
//argv: [fpInput]; 輸入JSON: { fpFormatter(formatter.mjs之路徑), fdBase(各案之輸出資料夾之上層), fast, cases: [{ ms(假時鐘之現在,毫秒), interval, timeZone(null代表未給) }] }
//stdout輸出單行JSON: { offJan, offJul, gapHour, skipDay, keys }; offJan、offJul為系統時區於2026-01-15與2026-07-15之getTimezoneOffset(供父程序斷言TZ確已生效),
//gapHour為本機牆鐘2026-03-08 02:30之小時(系統時區為America/New_York時為3: 該牆鐘不存在而被往後推, 供父程序斷言空窗確實存在),
//skipDay為本機牆鐘2011-12-30 12:00之日(系統時區為Pacific/Apia時為31: 該日整日被跳過, 其餘為30);
//keys與cases逐項對應: 該案formatter建出之檔名(單一檔), 多於或少於1個檔時為各檔以逗號相接, formatter建立即拋錯時為'THROW:<message>'
//fast為true時不真的建檔: 攔截fs.createWriteStream只記錄其檔名(各案共用同一資料夾, 免去每案建資料夾與檔案之成本, 供大量案之格網與對拍), 為false時每案各建資料夾與檔案(fdBase/c<序號>)


let input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))


//假時鐘: 全域Date之無引數建構與Date.now()皆回傳nowMs, 有引數之建構與其餘靜態方法不變
let RealDate = Date
let nowMs = RealDate.now()
globalThis.Date = class extends RealDate {
    constructor(...args) {
        if (args.length === 0) {
            super(nowMs)
        }
        else {
            super(...args)
        }
    }

    static now() {
        return nowMs
    }
}


//fast, 攔截fs.createWriteStream(formatter以預設匯入之fs物件呼叫, 屬性於呼叫時才查), 只記錄檔名並回傳丟棄資料之Writable
let fast = input.fast === true
let created = []
if (fast) {
    fs.createWriteStream = (fp) => {
        created.push(path.basename(fp))
        return new Writable({
            write(chunk, encoding, callback) {
                callback()
            },
        })
    }
}


let formatter = (await import(pathToFileURL(input.fpFormatter).href)).default


let keys = []
for (let [i, c] of input.cases.entries()) {
    nowMs = c.ms
    created = []
    let fdLog = path.join(input.fdBase, fast ? 'fast' : `c${i}`)
    try {
        let stream = await formatter({ fdLog, interval: c.interval, timeZone: c.timeZone })
        await new Promise((resolve) => {
            stream.end(() => resolve())
        })
        keys.push(fast ? created.join(',') : fs.readdirSync(fdLog).join(','))
    }
    catch (err) {
        keys.push(`THROW:${err.message}`)
    }
}


console.log(JSON.stringify({
    offJan: new RealDate(RealDate.UTC(2026, 0, 15, 12)).getTimezoneOffset(),
    offJul: new RealDate(RealDate.UTC(2026, 6, 15, 12)).getTimezoneOffset(),
    gapHour: new RealDate(2026, 2, 8, 2, 30).getHours(),
    skipDay: new RealDate(2011, 11, 30, 12).getDate(),
    keys,
}))
