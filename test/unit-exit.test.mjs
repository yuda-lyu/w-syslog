import fs from 'fs'
import path from 'path'
import assert from 'assert'
import kit from './tools/kit.mjs'
import formatter from '../src/formatter.mjs'


//行程結束時之可觀察性(規則帳本R25、R8): 'exit'掛勾內事件迴圈不再執行, 相依之'error'與worker之訊息永不送達;
//K15: 未能確認寫出完成者於stderr同步寫一行固定訊息(資料完整時不得出現); K16: 寫入回呼之失敗亦回報, 結束時未送達者同步補發'writeError'與stderr行, 不重複
//故障注入見test/fixtures/preload-ts-worker.mjs; 寫檔失敗之觸發法: log檔名被資料夾占用(開檔成功、寫入時EISDIR)或log檔唯讀(開檔即失敗)


let fdRoot = kit.fdTmp('unit-exit')
let fpChild = path.join(fdRoot, 'child.mjs')
let fpChildBorn = path.join(fdRoot, 'childBorn.mjs')
let fpChildMany = path.join(fdRoot, 'childMany.mjs')
let fpChildRaw = path.join(fdRoot, 'childRaw.mjs')


//child.mjs之argv: fdLog scenario
//log之msg固定含SECRET-LOG, 供斷言退出訊息不含日誌內容; writeError以同步寫入fd 1記錄(行程結束中呼叫之監聽器亦收得到)
let child = `import fs from 'fs'
import { createRequire } from 'module'
let { default: WSyslog } = await import(${JSON.stringify(kit.urlSrcWSyslog)})
let [fdLog, scenario] = process.argv.slice(2)
let out = (s) => fs.writeSync(1, s + '\\n')
//取得transport實例: 建立後之unref()呼叫即帶出實例
let ThreadStream = createRequire(createRequire(${JSON.stringify(kit.urlSrcWSyslog)}).resolve('pino'))('thread-stream')
let transport = null
let unref = ThreadStream.prototype.unref
ThreadStream.prototype.unref = function() {
    transport = this
    unref.call(this)
}
//multi-exit、many-exit、clear-timeout-起首者須讀寫檔失敗之共享記憶體以條件同步, sab-起首者代formatter寫入之: 於建立前攔截其建構(以大小區別: 相依自身者為4MB與百餘位元組)
let SAB = SharedArrayBuffer
let sabFail = null
if (scenario === 'multi-exit' || scenario === 'many-exit' || scenario.startsWith('clear-timeout-') || scenario.startsWith('sab-')) {
    globalThis.SharedArrayBuffer = class extends SAB {
        constructor(n) {
            super(n)
            if (n >= 1024 && n <= 1024 * 1024) sabFail = this
        }
    }
}
let log = WSyslog({ fdLog, interval: 'day', timeZone: 'UTC' })
let nWerr = 0
let waiters = []
log.on('writeError', (err) => {
    nWerr++
    out('WERR ' + JSON.stringify({ isError: err instanceof Error, code: err.code, syscall: err.syscall, path: err.path, message: err.message }))
    waiters.splice(0).forEach((f) => f())
    if (scenario === 'terminate-exit') {
        process.exit(0)
    }
})
//以writeError實際發出為同步點; 20秒僅為上限, 亦使事件迴圈存活(transport已unref)
let awaitWriteError = (n) => new Promise((resolve) => {
    if (nWerr >= n) {
        resolve()
        return
    }
    let guard = setTimeout(resolve, 20000)
    waiters.push(() => {
        clearTimeout(guard)
        resolve()
    })
})
let waitReady = async () => {
    let t0 = Date.now()
    while (!transport.ready && Date.now() - t0 < 20000) {
        await new Promise((resolve) => setTimeout(resolve, 20))
    }
    out('READY ' + transport.ready)
}
let write = (i = 0) => log.info({ event: 'x', msg: 'SECRET-LOG-' + i })

if (scenario === 'natural') {
    write()
}
else if (scenario === 'ready-natural') {
    await waitReady()
    write()
}
else if (scenario === 'exit') {
    write()
    process.exit(0)
}
else if (scenario === 'clear') {
    write()
    //讓thread-stream之nextFlush先執行, 使clear內之end()於呼叫當下即同步收尾
    await new Promise((resolve) => setImmediate(resolve))
    await log.clear()
    out('CLEARED')
}
else if (scenario === 'burst-clear') {
    write(0)
    write(1)
    write(2)
    await log.clear()
    out('CLEARED')
}
else if (scenario === 'wait-natural') {
    write()
    await awaitWriteError(1)
}
else if (scenario === 'worker-stderr') {
    //worker自身寫出之stderr(Node經此串流轉送): 其與writeError分由兩處送達, 故於通報後另留否定觀察窗
    let got = ''
    transport.worker.stderr.on('data', (d) => {
        got += d
    })
    write()
    await awaitWriteError(1)
    await new Promise((resolve) => setTimeout(resolve, 300))
    out('WORKER-STDERR ' + JSON.stringify(got))
}
else if (scenario === 'old-formatter') {
    //舊版formatter之回報不帶text(其worker已自行寫stderr)
    transport.emit('wsyslogFormatterError', { message: 'EOLD: report of an older formatter', code: 'EOLD', syscall: 'write', path: null })
    //欄位非字串或缺漏者(舊版formatter未正規化)
    transport.emit('wsyslogFormatterError', { message: 'ERAW', code: 123, syscall: {}, path: 'p' })
    transport.emit('wsyslogFormatterError', { message: 'ENONE' })
    write()
}
else if (scenario === 'twice') {
    write(0)
    await awaitWriteError(1)
    //worker於內層串流收尾後才重開檔(其時點主緒不可見), 故持續寫入至第2次通報出現; 20秒僅為上限
    let t0 = Date.now()
    for (let i = 1; nWerr < 2 && Date.now() - t0 < 20000; i++) {
        write(i)
        await new Promise((resolve) => setTimeout(resolve, 50))
    }
    await log.clear()
}
else if (scenario === 'terminate-exit') {
    write()
    await waitReady()
    transport.worker.terminate()
    setTimeout(() => out('NO-WRITE-ERROR'), 20000)
}
else if (scenario.startsWith('exit-handler-')) {
    //於WSyslog()之後、worker就緒前掛上之'exit'監聽器晚於pino就緒前之退出掛勾: 其內寫入之紀錄不會寫出;
    //worker就緒後pino改掛之掛勾反在其後: 紀錄仍會寫出(exit-handler-then-ready)
    process.on('exit', () => {
        if (scenario === 'exit-handler-debug') {
            log.debug({ event: 'x', msg: 'SECRET-LOG-debug' })
        }
        else {
            log.info({ event: 'x', msg: 'SECRET-LOG-bye' })
        }
        out('EXIT-HANDLER-RAN')
        out('READY-AT-EXIT ' + transport.ready)
    })
    if (scenario === 'exit-handler-then-ready') {
        await waitReady()
    }
    write()
}
else if (scenario === 'two-natural' || scenario === 'two-ready') {
    //A(本例之log, 寫檔失敗)之writeError監聽器呼叫process.exit(); B為另一實例, 其紀錄不得因而遺失
    //two-ready須固定就緒順序(A先於B): pino依就緒順序於結束時逐一收尾, A須在前
    if (scenario === 'two-ready') {
        await waitReady()
    }
    let logB = WSyslog({ fdLog: fdLog + '-b', interval: 'day', timeZone: 'UTC' })
    let transportB = transport
    log.on('writeError', () => {
        out('B-ENDED ' + transportB.writableEnded)
        process.exit(0)
    })
    if (scenario === 'two-ready') {
        await waitReady()
    }
    write()
    for (let i = 0; i < 3; i++) {
        logB.info({ event: 'x', msg: 'SECRET-LOG-b' + i })
    }
}
else if (scenario === 'multi-exit' || scenario === 'many-exit') {
    //主緒不讓出事件迴圈(worker之回報永不送達), 逐筆推入直到formatter記下所需次數之失敗, 其後結束
    let nNeed = scenario === 'multi-exit' ? 2 : 10
    let fails = () => Atomics.load(new Int32Array(sabFail, 0, 1), 0)
    let nap = new Int32Array(new SAB(4))
    let t0 = Date.now()
    for (let i = 0; fails() < nNeed && Date.now() - t0 < 20000; i++) {
        write(i)
        transport.flushSync()
        Atomics.wait(nap, 0, 0, 20)
    }
    out('FAILS ' + fails())
    Atomics.wait(nap, 0, 0, 100)
    let ia = new Int32Array(sabFail, 0, 2)
    out('SEQ ' + JSON.stringify(JSON.parse(Buffer.from(sabFail, 8, Atomics.load(ia, 1)).toString('utf8')).map((r) => r.i)))
    process.exit(0)
}
else if (scenario.startsWith('clear-timeout-')) {
    //主緒不讓出事件迴圈直到formatter記下失敗(其回報尚未送達), 其後之clear經逾時分支終止worker
    let nap = new Int32Array(new SAB(4))
    let t0 = Date.now()
    write()
    while (Atomics.load(new Int32Array(sabFail, 0, 1), 0) < 1 && Date.now() - t0 < 20000) {
        transport.flushSync()
        Atomics.wait(nap, 0, 0, 20)
    }
    out('WERR-BEFORE ' + nWerr)
    let pm = log.clear({ timeLimit: 1 })
    Atomics.wait(nap, 0, 0, 30)
    await pm
    if (scenario === 'clear-timeout-exit') {
        process.exit(0)
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
}
else if (scenario.startsWith('sab-')) {
    //以跨版契約(R6)之格式代formatter寫入共享記憶體, 確定性驗主緒之結束時補發(不依賴寫檔失敗之時序與平台)
    let rec = (i, message) => ({ i, message, code: 'ETEST', syscall: 'write', path: null })
    let fabricate = (n, list) => {
        let ia = new Int32Array(sabFail, 0, 2)
        Atomics.store(ia, 1, Buffer.from(sabFail, 8).write(JSON.stringify(list), 'utf8'))
        Atomics.store(ia, 0, n)
    }
    await waitReady()
    if (scenario === 'sab-part') {
        //第1次已於執行中送達, 第2次未送達即結束
        transport.emit('wsyslogFormatterError', { ...rec(1, 'EA: delivered'), text: 'w-syslog formatter error: EA: delivered\\n' })
        fabricate(2, [rec(1, 'EA: delivered'), rec(2, 'EB: pending')])
    }
    else if (scenario === 'sab-omit') {
        fabricate(9, Array.from({ length: 8 }, (v, k) => rec(k + 2, 'E' + (k + 2))))
    }
    else if (scenario === 'sab-late') {
        //使用端於'exit'監聽器(晚於本模組之補發者)內呼叫clear()時才讀到之失敗, 就地發出
        process.on('exit', () => {
            fabricate(1, [rec(1, 'ELATE: after tail')])
            log.clear()
        })
    }
    else if (scenario === 'sab-unrec') {
        //未帶text之回報(formatter未能記入共享記憶體者)不計入共享記憶體之次數, 其後記入而未送達者仍須補發
        transport.emit('wsyslogFormatterError', rec(1, 'EA: not recorded'))
        fabricate(1, [rec(1, 'EB: pending')])
    }
    else if (scenario.startsWith('sab-read-')) {
        //主緒讀取期間formatter仍在改寫: 以JSON.parse(讀出內容之後)與Atomics.wait(等待改寫完成)為接點, 於其內代formatter改寫
        let ia = new Int32Array(sabFail, 0, 2)
        let list = (from) => Array.from({ length: 8 }, (v, k) => rec(k + from, 'ERW' + (k + from))) //第1至8次與第2至9次之位元組數相同
        let waits = []
        let onWait = () => {}
        let wait = Atomics.wait
        Atomics.wait = (ta, ...args) => {
            if (ta.buffer !== sabFail) {
                return wait(ta, ...args)
            }
            waits.push(args)
            onWait()
            return 'timed-out'
        }
        let parse = JSON.parse
        let onParse = (f) => {
            JSON.parse = (s, ...rest) => {
                let r = parse(s, ...rest)
                if (!String(s).includes('ERW')) {
                    return r
                }
                JSON.parse = parse
                return f(r)
            }
        }
        if (scenario === 'sab-read-busy') {
            //讀取時改寫中(位元組數為0), 等待期間完成
            fabricate(9, list(2))
            let n = Atomics.load(ia, 1)
            Atomics.store(ia, 1, 0)
            onWait = () => Atomics.store(ia, 1, n)
        }
        else if (scenario === 'sab-read-done') {
            //讀出第1至8次之後才改寫完成
            fabricate(8, list(1))
            onParse((r) => {
                fabricate(9, list(2))
                return r
            })
        }
        else if (scenario === 'sab-read-mixed') {
            //讀出期間改寫完成, 前半為舊內容而後半為新內容(少第5次)
            fabricate(8, list(1))
            onParse((r) => {
                fabricate(9, list(2))
                return [...r.slice(0, 4), ...list(2).slice(4)]
            })
        }
        else if (scenario === 'sab-read-begun') {
            //讀出第1至8次之後才開始改寫, 等待期間完成
            fabricate(8, list(1))
            onParse((r) => {
                Atomics.store(ia, 1, 0)
                return r
            })
            onWait = () => fabricate(9, list(2))
        }
        else {
            //sab-read-stuck: 始終為改寫中(worker於改寫中被終止)
            fabricate(1, [rec(1, 'ERW1')])
            Atomics.store(ia, 1, 0)
        }
        process.on('exit', () => out('WAITS ' + JSON.stringify(waits)))
    }
    else {
        //sab-host-hook: 排在本實例後之退出掛勾(使用端以pino所用之on-exit-leak-free登記者, 如其自身之pino transport)
        globalThis.hostRef = {}
        createRequire(createRequire(${JSON.stringify(kit.urlSrcWSyslog)}).resolve('pino'))('on-exit-leak-free').register(globalThis.hostRef, () => out('HOST-HOOK'))
        log.on('writeError', () => process.exit(0))
        fabricate(1, [rec(1, 'EHOOK: pending')])
    }
}
`


//childRaw.mjs之argv: fdLog mode; 直接以pino.transport載入formatter(舊版主緒之情形): mode 'none'不給sabFail, 'tiny'給容不下表頭者, 'small'給容得下表頭而容不下1次失敗者
let childRaw = `import fs from 'fs'
import { createRequire } from 'module'
let pino = createRequire(${JSON.stringify(kit.urlSrcWSyslog)})('pino')
let [fdLog, mode] = process.argv.slice(2)
let options = { interval: 'day', timeZone: 'UTC', fdLog }
if (mode === 'tiny') {
    options.sabFail = new SharedArrayBuffer(4)
}
if (mode === 'small') {
    options.sabFail = new SharedArrayBuffer(64)
}
let transport = pino.transport({ targets: [{ level: 'info', target: ${JSON.stringify(new URL('../src/formatter.mjs', import.meta.url).href)}, options }] })
let got = ''
let n = 0
let guard = null
//以回報事件與worker之stderr皆到為同步點; 20秒僅為上限
let seen = new Promise((resolve) => {
    guard = setTimeout(resolve, 20000)
    let check = () => {
        if (n > 0 && got.includes('w-syslog formatter error:')) {
            resolve()
        }
    }
    transport.on('wsyslogFormatterError', (info) => {
        fs.writeSync(1, 'INFO ' + JSON.stringify(Object.keys(info).sort()) + '\\n')
        n++
        check()
    })
    transport.worker.stderr.on('data', (d) => {
        got += d
        check()
    })
})
pino(transport).info('SECRET-LOG')
await seen
clearTimeout(guard)
fs.writeSync(1, 'WORKER-STDERR ' + JSON.stringify(got) + '\\n')
transport.end()
`


//childBorn.mjs之argv: fdLog mode; 記錄器建立於'exit'掛勾內(mode以first-起首者為本行程首個實例)
let childBorn = `import fs from 'fs'
let { default: WSyslog } = await import(${JSON.stringify(kit.urlSrcWSyslog)})
let [fdLog, mode] = process.argv.slice(2)
let opt = { interval: 'day', timeZone: 'UTC' }
if (mode === 'later-info') {
    WSyslog({ ...opt, fdLog: fdLog + '-a' }).info({ event: 'x', msg: 'SECRET-LOG-a' })
}
process.on('exit', () => {
    let log = WSyslog({ ...opt, fdLog })
    log[mode.endsWith('debug') ? 'debug' : 'info']({ event: 'x', msg: 'SECRET-LOG-born' })
    fs.writeSync(1, 'BORN\\n')
})
`


//childMany.mjs之argv: fdLog n [max]; 同步建立n個實例(max給定時先設為宿主之監聽器上限), 各寫一筆後clear
let childMany = `let { default: WSyslog } = await import(${JSON.stringify(kit.urlSrcWSyslog)})
let [fdLog, n, max] = process.argv.slice(2)
if (max !== undefined) {
    process.setMaxListeners(Number(max))
}
let logs = []
for (let i = 0; i < Number(n); i++) {
    logs.push(WSyslog({ fdLog: fdLog + '-' + i, interval: 'day', timeZone: 'UTC' }))
}
for (let log of logs) {
    log.info({ event: 'x', msg: 'SECRET-LOG' })
}
await Promise.all(logs.map((log) => log.clear()))
`


//log檔名被資料夾占用時: Windows開檔成功而寫入時失敗(單一串流, 次數確定); POSIX開檔即失敗, 建立時之開檔與其後紀錄之重開可能各失敗一次
let occupiedFailsAtWrite = process.platform === 'win32'


function assertTimes(n, msg) {
    if (occupiedFailsAtWrite) {
        assert.strict.equal(n, 1, `須恰一次, ${msg}`)
    }
    else {
        assert.ok(n >= 1, `須至少一次, ${msg}`)
    }
}


function utcDay(offsetDay = 0) {
    return new Date(Date.now() + offsetDay * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}


function count(s, sub) {
    return s.split(sub).length - 1
}


function countX(fdLog) {
    return kit.readLog(fdLog).rows.filter((r) => r.event === 'x').length
}


function werrs(stdout) {
    return stdout.split('\n').filter((l) => l.startsWith('WERR ')).map((l) => JSON.parse(l.slice(5)))
}


//assertSeq, 共享記憶體所留紀錄之i須為第幾次失敗(自1起、連續, 至多最近8次)
function assertSeq(stdout, nFail) {
    let seq = JSON.parse((stdout.match(/SEQ (.*)/) || [])[1] || '[]')
    let last = seq[seq.length - 1]
    assert.ok(last >= nFail, `紀錄之序號: ${stdout}`)
    let n = Math.min(last, 8)
    assert.strict.deepEqual(seq, Array.from({ length: n }, (v, k) => last - n + 1 + k), `紀錄之序號須連續: ${stdout}`)
}


//mkFd, 建立案例專用之log資料夾; mode: 'plain'、'occupied'(今日與明日之log檔名建成資料夾)、'readonly'(今日與明日之log檔唯讀)
function mkFd(name, mode = 'plain') {
    let fd = path.join(fdRoot, name)
    fs.mkdirSync(fd, { recursive: true })
    for (let d of [utcDay(0), utcDay(1)]) {
        let fp = path.join(fd, `${d}.log`)
        if (mode === 'occupied') {
            fs.mkdirSync(fp)
        }
        if (mode === 'readonly') {
            fs.writeFileSync(fp, '')
            fs.chmodSync(fp, 0o444)
        }
    }
    return fd
}


//isReadonlyEnforced, 唯讀屬性是否確使開檔失敗(以root執行之POSIX環境不受唯讀限制)
function isReadonlyEnforced() {
    let fp = path.join(fdRoot, 'probe-readonly')
    fs.writeFileSync(fp, '')
    fs.chmodSync(fp, 0o444)
    try {
        fs.closeSync(fs.openSync(fp, 'a'))
        return false
    }
    catch (err) {
        return true
    }
    finally {
        fs.chmodSync(fp, 0o666)
    }
}


function run(fd, scenario, fault = '') {
    let env = {}
    if (fault !== '') {
        env.NODE_OPTIONS = `${process.env.NODE_OPTIONS || ''} --import=${new URL('./fixtures/preload-ts-worker.mjs', import.meta.url).href}`.trim()
        env.WSL_TEST_FAULT = fault
    }
    //90秒僅為防卡死之上限
    return kit.runNode([fpChild, fd, scenario], { timeout: 90000, env })
}


function restoreWritable(fd) {
    if (!fs.existsSync(fd)) {
        return
    }
    for (let e of fs.readdirSync(fd, { withFileTypes: true })) {
        let fp = path.join(fd, e.name)
        if (e.isDirectory()) {
            restoreWritable(fp)
        }
        else {
            fs.chmodSync(fp, 0o666)
        }
    }
}


describe('WSyslog exit', function() {

    before(function() {
        restoreWritable(fdRoot)
        kit.rmrf(fdRoot)
        fs.mkdirSync(fdRoot, { recursive: true })
        fs.writeFileSync(fpChild, child)
        fs.writeFileSync(fpChildBorn, childBorn)
        fs.writeFileSync(fpChildMany, childMany)
        fs.writeFileSync(fpChildRaw, childRaw)
    })

    after(function() {
        restoreWritable(fdRoot)
        kit.rmrf(fdRoot)
    })

    //K15: 各放棄路徑各需約10秒(相依之內建上限), 併行啟動後逐案斷言
    let slow = {}
    describe('K15: 相依放棄時之退出訊息', function() {

        before(async function() {
            let jobs = {
                preReady: [mkFd('k15-pre'), 'natural', 'slow-write'],
                postReady: [mkFd('k15-post'), 'ready-natural', 'slow-write'],
                explicitExit: [mkFd('k15-explicit'), 'exit', 'slow-write'],
                flushSync: [mkFd('k15-flush'), 'natural', 'slow-start'],
                clear: [mkFd('k15-clear'), 'clear', 'slow-write'],
            }
            await Promise.all(Object.entries(jobs).map(async ([k, [fd, scenario, fault]]) => {
                slow[k] = { fd, ...(await run(fd, scenario, fault)) }
            }))
        })

        for (let [k, label] of [['preReady', 'worker READY前之自然退出'], ['postReady', 'worker READY後之自然退出'], ['explicitExit', '呼叫process.exit()']]) {
            it(`K15: ${label}而相依end()放棄時, stderr有恰一行固定訊息(不含日誌內容), 離開碼維持0`, function() {
                let r = slow[k]
                assert.strict.equal(r.killed, false, `行程須自行結束: ${r.stderr}`)
                //前提: 資料確實遺失(否則本案未重現放棄)
                assert.strict.equal(countX(r.fd), 0, `前提: 紀錄須未寫出: ${r.stderr}`)
                assert.strict.equal(r.code, 0, `離開碼不變: ${r.stderr}`)
                assert.strict.equal(count(r.stderr, `${kit.msgExitLoss}\n`), 1, `stderr須有恰一行固定訊息: ${r.stderr}`)
                assert.ok(!r.stderr.includes('SECRET'), `訊息不得含日誌內容: ${r.stderr}`)
            })
        }

        it('K15: 退出掛勾內flushSync逾時拋錯(worker啟動逾10秒)時, stderr亦有該固定訊息, 原錯誤與非0離開碼不變', function() {
            let r = slow.flushSync
            assert.strict.equal(r.killed, false, `行程須自行結束: ${r.stderr}`)
            assert.ok(r.stderr.includes('_flushSync took too long'), `前提: 相依之flushSync須逾時: ${r.stderr}`)
            assert.notStrictEqual(r.code, 0, '原有之拋錯行為不變')
            assert.strict.equal(count(r.stderr, `${kit.msgExitLoss}\n`), 1, `stderr須有恰一行固定訊息: ${r.stderr}`)
        })

        it('K15: clear()路徑之end()放棄由writeError與transport error通報, 不另印退出訊息(行程未在結束中)', function() {
            let r = slow.clear
            assert.strict.equal(r.code, 0, r.stderr)
            assert.ok(r.stdout.includes('CLEARED'), r.stdout)
            assert.ok(werrs(r.stdout).some((e) => e.message === 'end() took too long (10s)'), `前提: clear內之end()須放棄: ${r.stdout} ${r.stderr}`)
            assert.ok(r.stderr.includes('w-syslog transport error:'), r.stderr)
            assert.strict.equal(count(r.stderr, kit.msgExitLoss), 0, `非退出路徑不印退出訊息: ${r.stderr}`)
        })

    })

    it('K15不誤報: 資料完整之自然退出(worker READY前後)、process.exit()、await clear()後結束, stderr皆無退出訊息且筆數完整', async function() {
        let jobs = [['ok-pre', 'natural', 1], ['ok-post', 'ready-natural', 1], ['ok-exit', 'exit', 1], ['ok-clear', 'clear', 1]]
        //全部子程序結束後才斷言(run不reject), 失敗時不留執行中之子程序
        let rs = await Promise.all(jobs.map(async ([name, scenario, n]) => {
            let fd = mkFd(name)
            return { name, fd, n, r: await run(fd, scenario) }
        }))
        for (let { name, fd, n, r } of rs) {
            assert.strict.equal(r.code, 0, `${name}: ${r.stderr}`)
            assert.strict.equal(countX(fd), n, `${name}: 筆數須完整: ${r.stderr}`)
            assert.strict.equal(r.stderr, '', `${name}: stderr須為空: ${r.stderr}`)
        }
    })

    it('K15不誤報: 本模組加掛之\'exit\'監聽器不使宿主之監聽器上限警告提前(同步建立10個實例無警告、11個仍有); 宿主上限1者同額調高, 0(不設限)者維持', async function() {
        for (let [name, args, warned] of [['n10', ['10'], false], ['n11', ['11'], true], ['limit1', ['1', '1'], false], ['unlimited', ['1', '0'], false]]) {
            let fd = path.join(fdRoot, `k15-limit-${name}`)
            let r = await kit.runNode([fpChildMany, fd, ...args], { timeout: 90000 })
            assert.strict.equal(r.code, 0, `${name}: ${r.stderr}`)
            assert.strict.equal(countX(fd + '-0'), 1, `${name}: ${r.stderr}`)
            assert.strict.equal(r.stderr.includes('MaxListenersExceededWarning'), warned, `${name}: ${r.stderr}`)
            if (!warned) {
                assert.strict.equal(r.stderr, '', `${name}: stderr須為空: ${r.stderr}`)
            }
        }
    })

    it('K15: transport錯誤已經由writeError通報者, 其監聽器內process.exit()時不再另印退出訊息', async function() {
        let r = await run(mkFd('k15-reported'), 'terminate-exit')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.ok(werrs(r.stdout).some((e) => e.message === 'the worker thread exited'), `前提: 須先收到writeError: ${r.stdout} ${r.stderr}`)
        assert.ok(r.stderr.includes('w-syslog transport error:'), r.stderr)
        assert.strict.equal(count(r.stderr, kit.msgExitLoss), 0, r.stderr)
    })

    it('K15: 行程結束中、transport已收尾後呼叫log方法(紀錄不會寫出)時印退出訊息; pino本即濾除之debug不印', async function() {
        let fdInfo = mkFd('k15-late-info')
        let rInfo = await run(fdInfo, 'exit-handler-info')
        assert.strict.equal(rInfo.code, 0, rInfo.stderr)
        assert.ok(rInfo.stdout.includes('EXIT-HANDLER-RAN'), rInfo.stdout)
        assert.ok(rInfo.stdout.includes('READY-AT-EXIT false'), `前提: 結束時worker尚未就緒(監聽器晚於pino之掛勾): ${rInfo.stdout}`)
        assert.strict.equal(countX(fdInfo), 1, `前提: 結束中寫入之紀錄未寫出, 之前之紀錄已寫出: ${rInfo.stderr}`)
        assert.strict.equal(count(rInfo.stderr, `${kit.msgExitLoss}\n`), 1, rInfo.stderr)
        assert.ok(!rInfo.stderr.includes('SECRET'), rInfo.stderr)

        let fdDebug = mkFd('k15-late-debug')
        let rDebug = await run(fdDebug, 'exit-handler-debug')
        assert.strict.equal(rDebug.code, 0, rDebug.stderr)
        assert.ok(rDebug.stdout.includes('EXIT-HANDLER-RAN'), rDebug.stdout)
        assert.strict.equal(countX(fdDebug), 1, rDebug.stderr)
        assert.strict.equal(rDebug.stderr, '', rDebug.stderr)
    })

    it('K15不誤報: worker就緒前掛上之\'exit\'監聽器於就緒後之結束時寫入, 紀錄仍寫出而不印退出訊息', async function() {
        let fd = mkFd('k15-late-ready')
        let r = await run(fd, 'exit-handler-then-ready')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.ok(r.stdout.includes('READY true') && r.stdout.includes('EXIT-HANDLER-RAN'), r.stdout)
        assert.strict.equal(countX(fd), 2, `兩筆皆須寫出: ${r.stderr}`)
        assert.strict.equal(r.stderr, '', r.stderr)
    })

    it('K15: 建立於\'exit\'掛勾內之實例(首個實例與其後之實例)寫入時印退出訊息; 只呼叫被濾除之debug者不印', async function() {
        for (let [mode, n] of [['first-info', 1], ['later-info', 1], ['first-debug', 0]]) {
            let fd = path.join(fdRoot, `k15-born-${mode}`)
            let r = await kit.runNode([fpChildBorn, fd, mode], { timeout: 90000 })
            assert.strict.equal(r.code, 0, `${mode}: ${r.stderr}`)
            assert.ok(r.stdout.includes('BORN'), `${mode}: ${r.stdout}`)
            assert.strict.equal(countX(fd), 0, `${mode}: 前提: 紀錄未寫出`)
            assert.strict.equal(count(r.stderr, `${kit.msgExitLoss}\n`), n, `${mode}: ${r.stderr}`)
            assert.ok(!r.stderr.includes('SECRET'), `${mode}: ${r.stderr}`)
            if (mode === 'later-info') {
                assert.strict.equal(countX(fd + '-a'), 1, `先前實例之紀錄須已寫出: ${r.stderr}`)
            }
        }
    })

    for (let [scenario, label] of [['two-natural', 'worker就緒前'], ['two-ready', 'worker就緒後']]) {
        it(`K16: 結束時補發之writeError監聽器內呼叫process.exit(), 不使其他實例之紀錄遺失(${label})`, async function() {
            let fd = mkFd(`k16-${scenario}`, 'occupied')
            let r = await run(fd, scenario)
            assert.strict.equal(r.code, 0, r.stderr)
            assertTimes(werrs(r.stdout).length, `writeError: ${r.stdout} ${r.stderr}`)
            assert.ok(r.stdout.includes('B-ENDED true'), `發出時其他實例須已收尾: ${r.stdout} ${r.stderr}`)
            assert.strict.equal(countX(fd + '-b'), 3, `其他實例之紀錄須完整: ${r.stderr}`)
            if (scenario === 'two-ready') {
                assert.strict.equal(count(r.stdout, 'READY true'), 2, `前提: 兩實例皆須就緒: ${r.stdout}`)
            }
        })
    }

    it('K16(R8): 結束時未送達之多次失敗逐次通報, 不併為一次', async function() {
        let r = await run(mkFd('k16-multi', 'occupied'), 'multi-exit')
        assert.strict.equal(r.code, 0, r.stderr)
        let nFail = Number((r.stdout.match(/FAILS (\d+)/) || [])[1])
        assert.ok(nFail >= 2, `前提: 結束前須已失敗至少2次: ${r.stdout} ${r.stderr}`)
        let es = werrs(r.stdout)
        assert.ok(es.length >= nFail, `writeError須逐次: ${r.stdout} ${r.stderr}`)
        assert.ok(es.every((e) => e.code === 'EISDIR'), r.stdout)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error:'), es.length, `stderr須與writeError一一對應: ${r.stderr}`)
        assert.strict.equal(count(r.stderr, 'earlier formatter errors not shown'), 0, r.stderr)
        assertSeq(r.stdout, nFail)
    })

    it('K16(R8): 結束時未送達之失敗逾8次者, 通報最近8次並於stderr記其餘次數', async function() {
        let r = await run(mkFd('k16-many', 'occupied'), 'many-exit')
        assert.strict.equal(r.code, 0, r.stderr)
        let nFail = Number((r.stdout.match(/FAILS (\d+)/) || [])[1])
        assert.ok(nFail >= 10, `前提: 結束前須已失敗至少10次: ${r.stdout} ${r.stderr}`)
        assert.strict.equal(werrs(r.stdout).length, 8, `${r.stdout} ${r.stderr}`)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error:'), 8, r.stderr)
        let m = r.stderr.match(/w-syslog: (\d+) earlier formatter errors not shown/)
        assert.ok(m && Number(m[1]) >= nFail - 8, `其餘次數: ${r.stderr}`)
        assertSeq(r.stdout, nFail)
    })

    it('K16(R8): 部分失敗已於執行中送達者, 結束時只補發未送達者(stderr行帶其訊息)', async function() {
        let r = await run(mkFd('k16-sab-part'), 'sab-part')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.strict.deepEqual(werrs(r.stdout).map((e) => e.message), ['EA: delivered', 'EB: pending'], `${r.stdout} ${r.stderr}`)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error: EA: delivered\n'), 1, r.stderr)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error: EB: pending\n'), 1, r.stderr)
        assert.strict.equal(count(r.stderr, 'earlier formatter errors not shown'), 0, r.stderr)
        assert.strict.equal(count(r.stderr, kit.msgExitLoss), 0, r.stderr)
    })

    it('K16(R8): 未保留詳情之失敗僅1次時亦記其次數', async function() {
        let r = await run(mkFd('k16-sab-omit'), 'sab-omit')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.strict.deepEqual(werrs(r.stdout).map((e) => e.message), ['E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9'], `${r.stdout} ${r.stderr}`)
        assert.strict.equal(count(r.stderr, 'w-syslog: 1 earlier formatter errors not shown\n'), 1, r.stderr)
    })

    it('K16(R8): 補發者已執行後才讀到之失敗(使用端於其\'exit\'監聽器內呼叫clear())就地發writeError', async function() {
        let r = await run(mkFd('k16-sab-late'), 'sab-late')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.strict.deepEqual(werrs(r.stdout).map((e) => e.message), ['ELATE: after tail'], `${r.stdout} ${r.stderr}`)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error: ELATE: after tail\n'), 1, r.stderr)
    })

    it('K16: 結束時補發之writeError監聽器內呼叫process.exit(), 排在本實例後之退出掛勾(使用端之pino transport等)仍先執行', async function() {
        let r = await run(mkFd('k16-sab-host-hook'), 'sab-host-hook')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.ok(r.stdout.includes('READY true'), `前提: worker須就緒: ${r.stdout}`)
        assert.strict.deepEqual(werrs(r.stdout).map((e) => e.message), ['EHOOK: pending'], `${r.stdout} ${r.stderr}`)
        let iHook = r.stdout.indexOf('HOST-HOOK')
        assert.ok(iHook >= 0 && iHook < r.stdout.indexOf('WERR '), `其後之掛勾須先執行完才發出: ${r.stdout} ${r.stderr}`)
    })

    it('K16(R8): 未記入共享記憶體之回報(不帶text)不抵銷其後已記入而未送達者, 結束時仍補發', async function() {
        let r = await run(mkFd('k16-sab-unrec'), 'sab-unrec')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.strict.deepEqual(werrs(r.stdout).map((e) => e.message), ['EA: not recorded', 'EB: pending'], `${r.stdout} ${r.stderr}`)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error: EB: pending\n'), 1, r.stderr)
    })

    for (let [scenario, label] of [
        ['sab-read-busy', '讀取時正在改寫'],
        ['sab-read-done', '讀出後已改寫完成'],
        ['sab-read-mixed', '讀出期間改寫完成而前後半新舊相混'],
        ['sab-read-begun', '讀出後才開始改寫'],
    ]) {
        it(`K16(R8): 結束時worker仍在記錄失敗(${label}), 重讀後通報最近8次之詳情並記其餘次數`, async function() {
            let r = await run(mkFd(`k16-${scenario}`), scenario)
            assert.strict.equal(r.code, 0, r.stderr)
            assert.strict.deepEqual(werrs(r.stdout).map((e) => e.message), ['ERW2', 'ERW3', 'ERW4', 'ERW5', 'ERW6', 'ERW7', 'ERW8', 'ERW9'], `${r.stdout} ${r.stderr}`)
            assert.strict.equal(count(r.stderr, 'w-syslog: 1 earlier formatter errors not shown\n'), 1, r.stderr)
        })
    }

    it('K16(R8): 結束時共享記憶體始終為改寫中者, 重讀5次(共至多100毫秒)後放棄, 仍通報一次(無詳情)', async function() {
        let r = await run(mkFd('k16-sab-read-stuck'), 'sab-read-stuck')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.strict.deepEqual(werrs(r.stdout).map((e) => [e.message, e.code, e.syscall, e.path]), [['w-syslog formatter error', null, null, null]], `${r.stdout} ${r.stderr}`)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error: w-syslog formatter error\n'), 1, r.stderr)
        assert.strict.equal(count(r.stderr, 'earlier formatter errors not shown'), 0, r.stderr)
        //規則帳本R25規則四: 至多讀5次, 每次於位元組數(索引1)為0(改寫中)時至多等20毫秒
        assert.strict.deepEqual(JSON.parse(r.stdout.match(/WAITS (.*)/)[1]), Array(5).fill([1, 0, 20]), r.stdout)
    })

    for (let [scenario, label] of [['clear-timeout-exit', '隨即process.exit()'], ['clear-timeout-wait', '繼續執行']]) {
        it(`K16(R8): 寫檔失敗之回報未送達時clear()逾時終止worker, 其後${label}者仍通報, 不重複`, async function() {
            let r = await run(mkFd(`k16-${scenario}`, 'occupied'), scenario)
            assert.strict.equal(r.code, 0, r.stderr)
            assert.ok(r.stdout.includes('WERR-BEFORE 0'), `前提: 呼叫clear時尚未送達: ${r.stdout}`)
            assert.ok(r.stderr.includes('w-syslog clear: timeout, worker terminated'), `前提: 須經逾時分支: ${r.stderr}`)
            let es = werrs(r.stdout).filter((e) => e.code === 'EISDIR')
            assertTimes(es.length, `writeError: ${r.stdout} ${r.stderr}`)
            assert.strict.equal(count(r.stderr, 'w-syslog formatter error:'), es.length, r.stderr)
        })
    }

    for (let [scenario, n, extra] of [['burst-clear', 3, 'CLEARED'], ['natural', 1, '']]) {
        it(`K16(R8): 關閉log檔時才失敗者(${scenario === 'natural' ? '自然退出' : 'clear()'})亦通報恰一次, 紀錄已寫出`, async function() {
            let fd = mkFd(`k16-close-${scenario}`)
            let r = await run(fd, scenario, 'close-fail')
            assert.strict.equal(r.code, 0, r.stderr)
            assert.ok(r.stdout.includes(extra), r.stdout)
            assert.strict.equal(countX(fd), n, r.stderr)
            assert.strict.deepEqual(werrs(r.stdout).map((e) => [e.code, e.syscall, e.message]), [['EIO', 'close', 'EIO: i/o error, close']], `${r.stdout} ${r.stderr}`)
            assert.strict.equal(count(r.stderr, 'w-syslog formatter error:'), 1, r.stderr)
            assert.strict.equal(count(r.stderr, kit.msgExitLoss), 0, r.stderr)
        })
    }

    it('K16(R6): 主緒未給共享記憶體(舊版主緒)、其容不下表頭或容不下1次失敗時, worker自行寫stderr且回報不帶text', async function() {
        for (let mode of ['none', 'tiny', 'small']) {
            let r = await kit.runNode([fpChildRaw, mkFd(`k16-raw-${mode}`, 'occupied'), mode], { timeout: 90000 })
            assert.strict.equal(r.code, 0, `${mode}: ${r.stderr}`)
            assert.strict.equal((r.stdout.match(/INFO (.*)/) || [])[1], JSON.stringify(['code', 'message', 'path', 'syscall']), `${mode}: ${r.stdout} ${r.stderr}`)
            let m = r.stdout.match(/WORKER-STDERR (.*)/)
            assert.ok(m && JSON.parse(m[1]).includes('w-syslog formatter error:'), `${mode}: worker須自行寫出: ${r.stdout} ${r.stderr}`)
        }
    })

    for (let [scenario, label, extra] of [['burst-clear', '緊接clear()(同批3筆)', 'CLEARED'], ['natural', '緊接自然退出(worker READY前)', ''], ['ready-natural', '緊接自然退出(worker READY後)', 'READY true']]) {
        it(`K16(R8): 寫檔失敗後${label}, writeError(payload為Error帶code/syscall/message)與stderr之formatter error各一一對應, 同一次失敗不重複`, async function() {
            let r = await run(mkFd(`k16-${scenario}`, 'occupied'), scenario)
            assert.strict.equal(r.code, 0, `宿主不可被殺: ${r.stderr}`)
            assert.ok(r.stdout.includes(extra), r.stdout)
            let es = werrs(r.stdout)
            assertTimes(es.length, `writeError: ${r.stdout} ${r.stderr}`)
            assert.strict.equal(es[0].isError, true)
            assert.strict.equal(es[0].code, 'EISDIR')
            assert.strict.equal(es[0].syscall, occupiedFailsAtWrite ? 'write' : 'open')
            assert.ok(es[0].message.startsWith('EISDIR: illegal operation on a directory'), es[0].message)
            if (occupiedFailsAtWrite) {
                assert.strict.equal(es[0].path, null, 'payload之path欄恆在, 寫入失敗者為null')
            }
            assert.strict.equal(count(r.stderr, 'w-syslog formatter error:'), es.length, `stderr須與writeError一一對應: ${r.stderr}`)
            assert.strict.equal(count(r.stderr, kit.msgExitLoss), 0, `收尾已完成, 不印退出訊息: ${r.stderr}`)
        })
    }

    it('K16(R8): 開檔即失敗(log檔唯讀)後緊接自然退出或clear(), writeError帶path與syscall(open)', async function() {
        if (!isReadonlyEnforced()) {
            this.skip()
        }
        for (let [scenario, extra] of [['natural', ''], ['burst-clear', 'CLEARED']]) {
            let fd = mkFd(`k16-ro-${scenario}`, 'readonly')
            let r = await run(fd, scenario)
            assert.strict.equal(r.code, 0, `${scenario}: ${r.stderr}`)
            assert.ok(r.stdout.includes(extra), r.stdout)
            //開檔失敗之次數視重開檔之時點而定(建立時之開檔失敗與其後紀錄之重開各算一次), 故只驗至少一次且與stderr一一對應
            let es = werrs(r.stdout)
            assert.ok(es.length >= 1, `${scenario}: 須有writeError: ${r.stdout} ${r.stderr}`)
            assert.ok(es[0].code === 'EPERM' || es[0].code === 'EACCES', es[0].code)
            assert.strict.equal(es[0].syscall, 'open')
            assert.strict.equal(path.basename(es[0].path || ''), `${utcDay(0)}.log`, es[0].path)
            assert.strict.equal(count(r.stderr, 'w-syslog formatter error:'), es.length, `${scenario}: ${r.stderr}`)
        }
    })

    it('K16(R8): 寫檔失敗已於執行中通報後自然退出, 結束時不重複通報', async function() {
        let r = await run(mkFd('k16-delivered', 'occupied'), 'wait-natural')
        assert.strict.equal(r.code, 0, r.stderr)
        let es = werrs(r.stdout)
        assertTimes(es.length, `writeError: ${r.stdout}`)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error:'), es.length, r.stderr)
    })

    it('K16(R8): 寫檔失敗之stderr行由主緒寫出(內容同console.error之錯誤全文), worker不另寫, 使結束時補發不致同一失敗印兩行', async function() {
        let r = await run(mkFd('k16-outlet', 'occupied'), 'worker-stderr')
        assert.strict.equal(r.code, 0, r.stderr)
        let es = werrs(r.stdout)
        assertTimes(es.length, `writeError: ${r.stdout}`)
        let m = r.stdout.match(/WORKER-STDERR (.*)/)
        assert.ok(m && JSON.parse(m[1]) === '', `worker不得自行寫出: ${r.stdout}`)
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error: [Error: EISDIR: illegal operation on a directory'), es.length, r.stderr)
        assert.ok(r.stderr.includes('code: \'EISDIR\''), `須帶錯誤之欄位: ${r.stderr}`)
    })

    it('K16(R6): 舊版formatter之回報(不帶text, stderr由其worker自行寫出)照發writeError, 其code、syscall、path非字串或缺漏者為null, 主緒不另寫stderr', async function() {
        let fd = mkFd('k16-old-formatter')
        let r = await run(fd, 'old-formatter')
        assert.strict.equal(r.code, 0, r.stderr)
        assert.strict.deepEqual(werrs(r.stdout).map((e) => [e.message, e.code, e.syscall, e.path]), [
            ['EOLD: report of an older formatter', 'EOLD', 'write', null],
            ['ERAW', null, null, 'p'],
            ['ENONE', null, null, null],
        ], r.stdout)
        assert.strict.equal(r.stderr, '', r.stderr)
        assert.strict.equal(countX(fd), 1, r.stderr)
    })

    it('K16(R8): 重開檔後之再次失敗各自通報(不是整個實例只通報一次)', async function() {
        let r = await run(mkFd('k16-twice', 'occupied'), 'twice')
        assert.strict.equal(r.code, 0, r.stderr)
        let n = werrs(r.stdout).length
        assert.ok(n >= 2, `重開檔後之再次失敗須再通報: ${r.stdout} ${r.stderr}`)
        //每次通報對應一行stderr, 不重複亦不漏
        assert.strict.equal(count(r.stderr, 'w-syslog formatter error:'), n, r.stderr)
    })

    it('K16(R8): 開檔即失敗而其後無任何寫入亦回報(內層串流之error事件)', async function() {
        if (!isReadonlyEnforced()) {
            this.skip()
        }
        let fd = mkFd('k16-idle', 'readonly')
        let lines = []
        let consoleError = console.error
        console.error = (...args) => lines.push(args)
        try {
            let stream = await formatter({ fdLog: fd, interval: 'day', timeZone: 'UTC' })
            //以回報出現為同步點; 10秒僅為上限
            let t0 = Date.now()
            while (lines.length === 0 && Date.now() - t0 < 10000) {
                await new Promise((resolve) => setTimeout(resolve, 20))
            }
            await new Promise((resolve) => stream.end(resolve))
        }
        finally {
            console.error = consoleError
        }
        assert.strict.deepEqual(lines.map((a) => a[0]), ['w-syslog formatter error:'], '須回報恰一次')
        assert.strict.equal(lines[0][1].syscall, 'open')
    })

    //直接呼叫formatter: 寫入或end()與開檔失敗之先後為確定(開檔為非同步I/O, 呼叫為同步)
    for (let [label, writes] of [['同一次失敗由寫入回呼與內層error事件兩處到達', 1], ['結束時才失敗(無任何寫入)', 0]]) {
        it(`K16(R8、R15): ${label}亦只回報一次, 不把錯誤傳給外層; 共享記憶體記錄次數與截斷後之錯誤`, async function() {
            if (!isReadonlyEnforced()) {
                this.skip()
            }
            //路徑長度逾500, 驗記錄之字串截斷後仍為可解析之JSON
            let seg = 'd'.repeat(100)
            let fd = mkFd(path.join(`k16-direct-${writes}`, seg, seg, seg, seg, seg), 'readonly')
            let sabFail = new SharedArrayBuffer(16 * 1024)
            let lines = []
            let consoleError = console.error
            console.error = (...args) => lines.push(args)
            let errOuter = []
            let errCbs = []
            let nAtEnd = -1
            try {
                let stream = await formatter({ fdLog: fd, interval: 'day', timeZone: 'UTC', sabFail })
                stream.on('error', (err) => errOuter.push(err))
                if (writes > 0) {
                    stream.write('{"msg":"w"}\n', (err) => errCbs.push(err))
                }
                await new Promise((resolve) => stream.end((err) => {
                    errCbs.push(err)
                    nAtEnd = lines.length
                    resolve()
                }))
                //內層'error'事件之否定觀察窗(不得有第二次回報)
                await new Promise((resolve) => setTimeout(resolve, 200))
            }
            finally {
                console.error = consoleError
            }
            assert.ok(errCbs.length === writes + 1 && errCbs.every((e) => !e), `外層之寫入與end回呼不可帶錯誤: ${errCbs.map((e) => e && e.message)}`)
            assert.strict.deepEqual(errOuter, [], '外層串流不可發出error')
            assert.strict.equal(nAtEnd, 1, '外層end回呼時須已回報(worker於其後即可結束)')
            assert.strict.deepEqual(lines.map((a) => a[0]), ['w-syslog formatter error:'], '須回報恰一次')
            let ia = new Int32Array(sabFail, 0, 2)
            assert.strict.equal(Atomics.load(ia, 0), 1, '失敗次數')
            let infos = JSON.parse(Buffer.from(sabFail, 8, Atomics.load(ia, 1)).toString('utf8'))
            assert.strict.deepEqual(infos.map((r) => r.i), [1], '共享記憶體之紀錄')
            let info = infos[0]
            let err = lines[0][1]
            assert.strict.equal(info.code, err.code)
            assert.strict.equal(info.syscall, 'open')
            assert.ok(err.path.length > 500, '前提: 路徑須逾500字元')
            assert.strict.equal(info.path, err.path.slice(0, 500))
            assert.strict.equal(info.message, err.message.slice(0, 500))
        })
    }

})
