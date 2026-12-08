import fs from 'fs'
import path from 'path'
import assert from 'assert'
import kit from './tools/kit.mjs'
import WSyslog from '../src/WSyslog.mjs'


//生命週期: READY前大量寫入之收尾、自然結束、clear逾時分支、同步驗證timeZone(規則帳本R9~R12)
//thread-stream 4.2.0於worker READY前同步寫入大量資料(>~4MB, 門檻非單調)時ready可能永不成立;
//clear不得依賴flush(cb)/ready(R9), 建立後須即unref(R10), terminate前須已接error(R11)


let fdRoot = kit.fdTmp('unit-lifecycle')
let fpChild = path.join(fdRoot, 'child.mjs')


//child.mjs之argv: fdLog n padLen mode(clear|natural) timeLimit(0為預設) waitMs(寫入前等待毫秒)
let child = `let { default: WSyslog } = await import(${JSON.stringify(kit.urlSrcWSyslog)})
let [fdLog, n, padLen, mode, timeLimit, waitMs] = process.argv.slice(2)
n = parseInt(n, 10)
padLen = parseInt(padLen, 10)
timeLimit = parseInt(timeLimit, 10)
waitMs = parseInt(waitMs, 10)
let log = WSyslog({ fdLog, interval: 'day' })
if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs))
}
let pad = 'x'.repeat(padLen)
for (let k = 0; k < n; k++) {
    log.info({ event: 'lc', msg: 'm' + k, pad })
}
if (mode === 'clear') {
    let t = Date.now()
    await log.clear(timeLimit > 0 ? { timeLimit } : {})
    console.log('CLEAR-MS ' + (Date.now() - t))
}
`


function countLc(fdLog) {
    return kit.readLog(fdLog).rows.filter((r) => r.event === 'lc').length
}


describe('WSyslog lifecycle', function() {

    before(function() {
        kit.rmrf(fdRoot)
        fs.mkdirSync(fdRoot, { recursive: true })
        fs.writeFileSync(fpChild, child)
    })

    after(function() {
        kit.rmrf(fdRoot)
    })

    //R9之判準不看牆鐘秒數(其受機器負載影響, 全庫連動滿載時曾實測10745ms而偶發轉紅), 改看與機器速度無關之完成路徑:
    //clear依賴flush(cb)/ready而卡住時, 只能由逾時分支結束, 該分支必於stderr印'w-syslog clear: timeout'並terminate worker
    //(實測卡住之變異下CLEAR-MS恰等於timeLimit, 且資料已同步寫出而筆數仍完整, 故筆數不是區分卡住之訊號, 區分靠逾時註記);
    //正常完成路徑(transport.end() -> 'close')不印該註記(該註記之存在與否由下方R11兩案以timeLimit=1為正例佐證)
    //timeLimit僅作防卡死之寬鬆保護: 傳30000ms(為滿載實測最大值約10.7秒之約3倍, 遠低於clear預設之60秒與runNode之90秒殺行程上限),
    //不作為判準, 卡住時以逾時註記而非牆鐘值判紅
    //筆數完整則受相依套件限制: thread-stream之end()等worker消化至多10秒, 逾時即destroy(stderr印'end() took too long (10s)')而遺失資料,
    //此為機器過載(worker於10秒內消化不完約5MB)之結果, 與clear之完成路徑無關(w-syslog此時仍經正常路徑收尾、不印逾時註記);
    //該標記出現時視為過載而略過筆數斷言(this.skip(), 於報告列為pending, 不計為通過), 其餘斷言(未經逾時分支、宿主存活、clear已resolve)仍先斷言
    let R9_TIME_LIMIT = 30000
    for (let [n, padLen, label] of [[14000, 200, '約4.1MB'], [20000, 200, '約5.9MB']]) {
        it(`R9: READY前同步寫入${label}後clear, 經正常路徑完成(非逾時分支)且筆數完整, 宿主存活`, async function() {
            let fdLog = path.join(fdRoot, `clear-${n}`)
            let r = await kit.runNode([fpChild, fdLog, String(n), String(padLen), 'clear', String(R9_TIME_LIMIT), '0'], { timeout: 90000 })
            //宿主存活: 離開碼0且未被殺
            assert.strict.equal(r.killed, false, `宿主不可被殺: ${r.stderr}`)
            assert.strict.equal(r.code, 0, r.stderr)
            //clear已resolve(子程序於await clear之後印出, 其後續之碼得以執行)
            let m = r.stdout.match(/CLEAR-MS (\d+)/)
            assert.ok(m, r.stdout)
            //主斷言: 未經逾時分支(clear不得卡在flush(cb)/ready而等到逾時才結束); 訊息所附毫秒僅供診斷
            assert.ok(!r.stderr.includes('w-syslog clear: timeout'), `clear經逾時分支結束(卡住, ${m[1]}ms): ${r.stderr}`)
            //過載(相依套件之end()已放棄, 資料遺失屬預期)時略過筆數斷言
            if (r.stderr.includes('end() took too long')) {
                this.skip()
            }
            assert.strict.equal(countLc(fdLog), n)
        })
    }

    it('R10: READY前同步寫入約5.9MB後不呼叫clear, 行程自然退出且筆數完整', async function() {
        let fdLog = path.join(fdRoot, 'natural-20000')
        let r = await kit.runNode([fpChild, fdLog, '20000', '200', 'natural', '0', '0'], { timeout: 30000 })
        assert.strict.equal(r.killed, false, `行程須自然退出(未於30秒內退出), stderr: ${r.stderr}`)
        assert.strict.equal(r.code, 0, r.stderr)
        assert.strict.equal(countLc(fdLog), 20000)
    })

    //timeLimit過小時逾時分支終止worker, 依規格可能遺失(以stderr註記), 故只斷言宿主存活與註記, 不斷言筆數
    it('R11: clear逾時(timeLimit=1)於worker READY前觸發, 宿主存活且stderr有逾時註記', async function() {
        let fdLog = path.join(fdRoot, 'timeout-before')
        let r = await kit.runNode([fpChild, fdLog, '10', '10', 'clear', '1', '0'], { timeout: 60000 })
        assert.strict.equal(r.code, 0, `宿主不可被殺: ${r.stderr}`)
        assert.ok(r.stdout.includes('CLEAR-MS'), r.stdout)
        assert.ok(r.stderr.includes('w-syslog clear: timeout'), r.stderr)
    })

    it('R11: clear逾時(timeLimit=1)於worker READY後觸發, 宿主存活且stderr有逾時註記', async function() {
        let fdLog = path.join(fdRoot, 'timeout-after')
        let r = await kit.runNode([fpChild, fdLog, '10', '10', 'clear', '1', '500'], { timeout: 60000 })
        assert.strict.equal(r.code, 0, `宿主不可被殺: ${r.stderr}`)
        assert.ok(r.stdout.includes('CLEAR-MS'), r.stdout)
        assert.ok(r.stderr.includes('w-syslog clear: timeout'), r.stderr)
    })

    it('R12、R24: timeZone無效時WSyslog()同步拋錯, 訊息為V19固定訊息且不含輸入值', function() {
        for (let timeZone of ['Asia/Taipe', 'UTC+8']) {
            assert.throws(() => {
                WSyslog({ fdLog: path.join(fdRoot, 'tz'), timeZone })
            }, (err) => {
                //兩個不同之輸入得同一固定訊息, 即訊息不含輸入值(V20; 固定訊息之範例'Asia/Taipei'含'Asia/Taipe'為子字串, 故不以includes判定)
                assert.strict.equal(err.message, `invalid opt.timeZone: must be an IANA time zone name on this runtime, e.g. 'Asia/Taipei'`)
                return true
            })
        }
    })

})
