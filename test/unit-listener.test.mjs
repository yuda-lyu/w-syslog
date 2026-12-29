import fs from 'fs'
import path from 'path'
import assert from 'assert/strict'
import kit from './tools/kit.mjs'


//使用端之事件監聽者出錯時之隔離(規則帳本R19規則二): 一個監聽者拋錯或其回傳之Promise被拒, 其餘監聽者照常收到, 不影響寫檔, 不成為未處理之拒絕
//一律於子程序驗: 未處理之拒絕依Node預設使行程以離開碼1結束, 即可觀察之判準


let fdRoot = kit.fdTmp('unit-listener')
let fpChild = path.join(fdRoot, 'child.mjs')
let MSG_LISTENER_FAIL = 'w-syslog: an event listener threw or rejected, later ones of this logger are not reported'
let levels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace']


//child.mjs之argv: fdLog; 結果以一列JSON寫至stdout
//各事件皆掛三個監聽者: 第1個同步拋錯、第2個為async而拒絕、第3個正常; seen依序記所收到者
let child = `import fs from 'fs'
import path from 'path'
let { default: WSyslog } = await import(${JSON.stringify(kit.urlSrcWSyslog)})
let fdLog = process.argv[2]
fs.mkdirSync(fdLog, { recursive: true })
for (let d of ['01', '02', '03']) {
    fs.writeFileSync(path.join(fdLog, '2000-01-' + d + '.log'), '')
}
let seen = []
let attach = (log, name) => {
    log.on(name, () => {
        seen.push([name, 1])
        throw new TypeError('SECRET-SYNC')
    })
    log.on(name, async () => {
        seen.push([name, 2])
        throw new Error('SECRET-ASYNC')
    })
    log.on(name, (payload) => {
        seen.push([name, 3, name === 'writeError' ? payload instanceof Error : Object.keys(payload)])
    })
}
let log = WSyslog({ fdLog, interval: 'day', timeZone: 'UTC', numKeep: 1 })
for (let name of [...${JSON.stringify(levels)}, 'delete', 'writeError']) {
    attach(log, name)
}
let threw = 0
for (let level of ${JSON.stringify(levels)}) {
    try {
        log[level]({ event: 'ls', msg: level })
    }
    catch (err) {
        threw++
    }
}
log.cleanLogs()
await log.clear()
log.info({ event: 'ls', msg: 'after clear' })
//第2個實例自行告知(每實例一次)
let log2 = WSyslog({ fdLog: fdLog + '-2', interval: 'day', timeZone: 'UTC' })
log2.on('info', () => Promise.reject(Object.assign(new Error('SECRET-CODE'), { code: 'EACCES' })))
log2.info({ event: 'ls', msg: 'second' })
await log2.clear()
await new Promise((resolve) => setImmediate(resolve))
fs.writeSync(1, JSON.stringify({ seen, threw }) + '\\n')
`


describe('WSyslog 事件監聽者出錯之隔離', function() {

    let r = null
    let out = null
    let fdLog = path.join(fdRoot, 'log')

    before(async function() {
        kit.rmrf(fdRoot)
        fs.mkdirSync(fdRoot, { recursive: true })
        fs.writeFileSync(fpChild, child)
        r = await kit.runNode([fpChild, fdLog], { timeout: 60000 })
        let line = r.stdout.split('\n').find((s) => s.startsWith('{'))
        out = line ? JSON.parse(line) : null
    })

    after(function() {
        kit.rmrf(fdRoot)
    })

    it('R19規則二: 監聽者拋錯或拒絕時log方法不拋錯, 行程不因未處理之拒絕而結束', function() {
        assert.equal(r.killed, false, r.stderr)
        assert.equal(r.code, 0, r.stderr)
        assert.ok(out !== null, r.stdout)
        assert.equal(out.threw, 0)
    })

    it('R19規則二: 六個等級、delete、writeError之其餘監聽者皆照常收到, 次序與payload不變, 且不另發error事件', function() {
        let of = (name) => out.seen.filter((s) => s[0] === name).map((s) => s.slice(1))
        for (let level of levels) {
            let once = [[1], [2], [3, ['args']]]
            let want = level === 'info' ? [...once, ...once] : once //info另於clear之後呼叫1次
            assert.deepEqual(of(level), want, level)
        }
        //numKeep為1, 舊檔3個加當日檔; 至少刪去舊檔, 每檔三個監聽者皆收到
        let del = of('delete')
        assert.ok(del.length >= 6 && del.length % 3 === 0, JSON.stringify(del))
        for (let i = 0; i < del.length; i += 3) {
            assert.deepEqual(del.slice(i, i + 3), [[1], [2], [3, ['fp', 'fn']]])
        }
        assert.deepEqual(of('writeError'), [[1], [2], [3, true]])
    })

    it('R19規則二: 監聽者出錯不影響寫檔, 各筆仍寫出', function() {
        let msgs = kit.readLog(fdLog).rows.map((x) => x.msg)
        assert.deepEqual(msgs, ['fatal', 'error', 'warn', 'info'])
    })

    it('R19規則二: 每個實例只於stderr告知一次, 附錯誤類型與系統錯誤碼, 不含錯誤文字', function() {
        let lines = r.stderr.split('\n').filter((s) => s.startsWith(MSG_LISTENER_FAIL)).map((s) => s.trim())
        assert.deepEqual(lines, [`${MSG_LISTENER_FAIL} (TypeError)`, `${MSG_LISTENER_FAIL} (Error EACCES)`])
        assert.ok(!r.stderr.includes('SECRET'), r.stderr)
    })

})
