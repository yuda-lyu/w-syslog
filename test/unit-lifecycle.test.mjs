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


//child.mjs之argv: fdLog n padLen mode(clear|natural|block-clear) timeLimit(0為預設) waitReady(1為寫入前等worker READY); block-clear須waitReady並載入故障注入之preload
let child = `let { default: WSyslog } = await import(${JSON.stringify(kit.urlSrcWSyslog)})
let [fdLog, n, padLen, mode, timeLimit, waitReady] = process.argv.slice(2)
n = parseInt(n, 10)
padLen = parseInt(padLen, 10)
timeLimit = parseInt(timeLimit, 10)
//ThreadStream取自被測者所載入之pino, 僅供下列兩種觀察(原函數照呼叫)
let { createRequire } = await import('module')
let ThreadStream = createRequire(createRequire(${JSON.stringify(kit.urlSrcWSyslog)}).resolve('pino'))('thread-stream')
let transport = null
if (waitReady === '1' || mode === 'clear') {
    //取得transport實例以讀其ready、writableEnded: 建立後之unref()呼叫即帶出實例
    let unref = ThreadStream.prototype.unref
    ThreadStream.prototype.unref = function() {
        transport = this
        unref.call(this)
    }
}
if (mode === 'natural') {
    //只觀察相依之end()結果: 自然退出時end()由process之'exit'掛勾呼叫, 放棄時之'error'以setImmediate排入而行程已在退出, 永不發出, 故於回傳後以同步寫入記之
    let { writeSync } = await import('fs')
    let end = ThreadStream.prototype.end
    ThreadStream.prototype.end = function() {
        end.call(this)
        writeSync(2, 'lc-child end(): ' + (this.writableErrored ? this.writableErrored.message : 'ok') + '\\n')
    }
}
let log = WSyslog({ fdLog, interval: 'day' })
if (mode === 'block-clear') {
    let { writeSync } = await import('fs')
    log.on('writeError', (err) => writeSync(1, 'WERR ' + err.message + '\\n'))
}
if (waitReady === '1') {
    //以READY之實際狀態為前提, 不以固定毫秒代之(負載下worker啟動逾固定值時, 案名所稱之READY後實際測到的是READY前); 20秒僅為上限
    let t0 = Date.now()
    while (!(transport && transport.ready) && Date.now() - t0 < 20000) {
        await new Promise((resolve) => setTimeout(resolve, 20))
    }
    console.log('READY-BEFORE-WRITE ' + Boolean(transport && transport.ready))
}
if (mode === 'block-clear') {
    //令worker卡在無窮迴圈(test/fixtures/preload-ts-worker.mjs)並以其回報之事件確認已卡住, 其後之terminate即確定性使thread-stream發'error'
    let blocked = new Promise((resolve) => transport.once('testBlocked', resolve))
    let guard = setTimeout(() => {}, 20000)
    transport.worker.postMessage({ code: 'TEST-BLOCK' })
    await blocked
    clearTimeout(guard)
    console.log('BLOCKED')
}
let pad = 'x'.repeat(padLen)
for (let k = 0; k < n; k++) {
    log.info({ event: 'lc', msg: 'm' + k, pad })
}
if (mode === 'clear' || mode === 'block-clear') {
    let t = Date.now()
    let resolved = false
    if (mode === 'clear') {
        //transport之'close'發出後, clear須不再等待其他事物即完成; 以一輪setImmediate為界, 與機器速度無關
        transport.once('close', () => setImmediate(() => console.log('RESOLVED-AT-CLOSE ' + resolved)))
    }
    let pm = log.clear(timeLimit > 0 ? { timeLimit } : {})
    if (mode === 'clear') {
        console.log('END-CALLED ' + transport.writableEnded) //clear返回時須已呼叫transport之end(), 不得先等flush(cb)或ready
    }
    await pm
    resolved = true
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

    //R9之判準為兩個可觀察之條件, 皆與機器速度無關, 不看牆鐘秒數亦不看是否逾時:
    //(一) clear()返回時transport之end()已呼叫(END-CALLED): 依賴flush(cb)/ready而卡住者於此為false;
    //(二) transport之'close'發出後clear隨即完成(RESOLVED-AT-CLOSE): 另等其他事物者於此為false
    //逾時分支之出現不作判準: 相依於flushSync與end()各自等worker至多10秒, 緩衝逾4MB者須填多次而各等一次, 合計可逾timeLimit,
    //機器過載時clear()之同步呼叫可較timeLimit久, 其後計時器先於'close'到期而走逾時分支, 此時clear並未卡住;
    //timeLimit僅作防卡死之保護: 30000ms(遠低於runNode之90秒殺行程上限)
    //筆數完整受上列兩個上限約束: 任一者(stderr之'took too long'或逾時註記)出現時為機器過載而遺失資料, 略過筆數斷言(this.skip(), 於報告列為pending, 不計為通過), 其餘斷言仍先斷言
    let R9_TIME_LIMIT = 30000
    for (let [n, padLen, label] of [[14000, 200, '約4.1MB'], [20000, 200, '約5.9MB']]) {
        it(`R9: READY前同步寫入${label}後clear, 不等flush或ready即收尾、transport關閉後隨即完成, 筆數完整, 宿主存活`, async function() {
            let fdLog = path.join(fdRoot, `clear-${n}`)
            let r = await kit.runNode([fpChild, fdLog, String(n), String(padLen), 'clear', String(R9_TIME_LIMIT), '0'], { timeout: 90000 })
            //宿主存活: 離開碼0且未被殺
            assert.strict.equal(r.killed, false, `宿主不可被殺: ${r.stderr}`)
            assert.strict.equal(r.code, 0, r.stderr)
            //clear已resolve(子程序於await clear之後印出, 其後續之碼得以執行)
            let m = r.stdout.match(/CLEAR-MS (\d+)/)
            assert.ok(m, r.stdout)
            //主斷言: 兩個可觀察之條件; 訊息所附毫秒僅供診斷
            assert.ok(r.stdout.includes('END-CALLED true'), `clear未即收尾(等flush或ready而卡住, ${m[1]}ms): ${r.stdout} ${r.stderr}`)
            //R25: await clear()之路徑(含相依放棄時, 由transport error通報)不印退出訊息
            assert.ok(!r.stderr.includes(kit.msgExitLoss), `clear路徑不可印退出訊息: ${r.stderr}`)
            let bTimeout = r.stderr.includes('w-syslog clear: timeout')
            if (!bTimeout) {
                assert.ok(r.stdout.includes('RESOLVED-AT-CLOSE true'), `transport關閉後clear未隨即完成(${m[1]}ms): ${r.stdout} ${r.stderr}`)
            }
            //過載(相依套件已放棄等待, 或其等待合計逾timeLimit; 資料遺失屬預期)時略過筆數斷言
            if (bTimeout || r.stderr.includes('took too long')) {
                this.skip()
            }
            assert.strict.equal(countLc(fdLog), n)
        })
    }

    //R10之判準比照R9(見上方註解): 未被殺、離開碼0照斷, 相依之end()逾時放棄(過載, 資料遺失屬預期)時略過筆數斷言;
    //與R9之差別: 自然退出路徑之放棄不印任何訊息(實測: stderr全空、離開碼0而筆數不足), 故過載標記取自子程序對end()結果之觀察(見child之natural分支),
    //且只認該行(end()放棄以外之遺失仍轉紅); 'lc-child end(): '須出現, 佐證觀察點仍接在相依之退出路徑上(相依改版使退出路徑不經此end()時本案轉紅, 而非失去過載之判別)
    //90秒僅為防卡死之上限(同R9), 非快慢判準: 不能自然退出時行程永不結束
    it('R10: READY前同步寫入約5.9MB後不呼叫clear, 行程自然退出且筆數完整', async function() {
        let fdLog = path.join(fdRoot, 'natural-20000')
        let r = await kit.runNode([fpChild, fdLog, '20000', '200', 'natural', '0', '0'], { timeout: 90000 })
        assert.strict.equal(r.killed, false, `行程須自然退出(未於90秒內退出), stderr: ${r.stderr}`)
        assert.strict.equal(r.code, 0, `行程須以離開碼0退出, stderr: ${r.stderr}`)
        assert.ok(r.stderr.includes('lc-child end(): '), `自然退出路徑未經transport之end(), stderr: ${r.stderr}`)
        //過載(相依套件之end()已放棄, 資料遺失屬預期)時略過筆數斷言; 放棄時須有退出訊息(R25)
        if (r.stderr.includes('lc-child end(): end() took too long')) {
            assert.ok(r.stderr.includes(kit.msgExitLoss), `end()放棄時須印退出訊息: ${r.stderr}`)
            this.skip()
        }
        let n = countLc(fdLog)
        assert.strict.equal(n, 20000, `筆數不足(${n}/20000), stderr: ${r.stderr}`)
        //資料完整時不得出現退出訊息(R25)
        assert.ok(!r.stderr.includes(kit.msgExitLoss), `不可誤報: ${r.stderr}`)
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
        let r = await kit.runNode([fpChild, fdLog, '10', '10', 'clear', '1', '1'], { timeout: 60000 })
        assert.ok(r.stdout.includes('READY-BEFORE-WRITE true'), `前提: clear前worker須已READY: ${r.stdout} ${r.stderr}`)
        assert.strict.equal(r.code, 0, `宿主不可被殺: ${r.stderr}`)
        assert.ok(r.stdout.includes('CLEAR-MS'), r.stdout)
        assert.ok(r.stderr.includes('w-syslog clear: timeout'), r.stderr)
    })

    //上兩案之terminate多半不使thread-stream發'error'(READY後案worker以0結束, READY前案僅偶發), 拿掉主緒之'error'監聽仍可能通過;
    //本案以卡在無窮迴圈之worker與超過共享緩衝區(4MB)之資料, 使end()延後、terminate確定性使worker以非0結束而發'error', 無監聽即成未捕捉例外
    it('R11: terminate引發之transport錯誤由主緒監聽接住(worker確定性卡住), 宿主存活並轉為writeError', async function() {
        let fdLog = path.join(fdRoot, 'timeout-blocked')
        let env = {
            NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --import=${new URL('./fixtures/preload-ts-worker.mjs', import.meta.url).href}`.trim(),
            WSL_TEST_FAULT: 'block-on-message',
        }
        let r = await kit.runNode([fpChild, fdLog, '5', String(1024 * 1024), 'block-clear', '1', '1'], { timeout: 60000, env })
        assert.ok(r.stdout.includes('BLOCKED'), `前提: worker須已卡住: ${r.stdout} ${r.stderr}`)
        assert.strict.equal(r.code, 0, `宿主不可被殺: ${r.stderr}`)
        assert.ok(r.stdout.includes('CLEAR-MS'), r.stdout)
        assert.ok(r.stderr.includes('w-syslog clear: timeout'), r.stderr)
        assert.ok(r.stderr.includes('w-syslog transport error: Error: the worker thread exited'), r.stderr)
        assert.ok(r.stdout.includes('WERR the worker thread exited'), r.stdout)
        assert.ok(!r.stderr.includes(kit.msgExitLoss), r.stderr)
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
