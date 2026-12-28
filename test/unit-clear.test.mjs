import fs from 'fs'
import path from 'path'
import assert from 'assert'
import { execFile } from 'child_process'
import { fileURLToPath } from 'url'
import _ from 'lodash-es'
import w from 'wsemi'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import WSyslog from '../src/WSyslog.mjs'


//獨立測試資料夾, 避免與其他測試檔在parallel模式下競用
let fdLog = './_logs_clear_test'
let fdLogChild = './_logs_clear_child' //子程序fixture用, 實際為`${fdLogChild}_${i}`
let fdLogStress = './_logs_clear_stress'
let fdLogAfter = './_logs_clear_after'
let fdLogAfter2 = './_logs_clear_after2'
let MSG_AFTER_CLEAR = 'w-syslog: a log method was called after clear(), the log was not written'


//fixture路徑錨定於本測試檔位置, 不受cwd影響
let fpFxExit = fileURLToPath(new URL('./fixtures/clear-exit.mjs', import.meta.url))
let fpFxAfter = fileURLToPath(new URL('./fixtures/log-after-clear.mjs', import.meta.url))


function runNode(args) {
    //以子程序執行fixture, 回傳{code, killed, stderr, ms}; timeout僅為防卡死之上限(逾時被殺時killed為true), 不作快慢之判準
    return new Promise((resolve) => {
        let ts = Date.now()
        execFile(process.execPath, args, { cwd: process.cwd(), timeout: 90000 }, (err, stdout, stderr) => {
            let code = err ? err.code : 0
            resolve({ code, killed: !!(err && err.killed), stderr, ms: Date.now() - ts })
        })
    })
}


function countLogLines(folder) {
    //統計資料夾內所有log檔的非空行數
    if (!w.fsIsFolder(folder)) {
        return 0
    }
    let n = 0
    for (let fn of fs.readdirSync(folder)) {
        let jj = fs.readFileSync(path.join(folder, fn), 'utf8')
        n += w.sep(jj, '\n').length
    }
    return n
}


function cleanAll() {
    w.fsDeleteFolder(fdLog)
    w.fsDeleteFolder(fdLogAfter)
    w.fsDeleteFolder(fdLogAfter2)
    for (let i = 0; i < 10; i++) {
        w.fsDeleteFolder(`${fdLogChild}_${i}`)
        w.fsDeleteFolder(`${fdLogStress}_${i}`)
    }
}


describe('WSyslog clear', function() {

    before(function() {
        cleanAll()
    })

    after(async function() {
        await w.delay(100)
        cleanAll()
    })

    it('clear後檔案內容立即完整, 不需delay等flush', async function() {

        let log = WSyslog({ fdLog, interval: 'day' })
        log.info({ event: 'runner', msg: 'start' })
        log.warn({ event: 'monitor-memory', msg: 'usage-high', ratio: 85.4 })
        log.error({ event: 'crash', msg: 'db connection', code: 500 })

        await log.clear()

        //clear已保證殘餘log全數寫出, 立即讀檔驗證
        let vpfs = w.fsTreeFolder(fdLog, { levelLimit: 1 })
        let fp = _.get(vpfs, `0.path`, '')
        let jj = fs.readFileSync(fp, 'utf8')
        let ss = w.sep(jj, '\n')
        let r = _.map(ss, (j) => {
            let v = JSON.parse(j)
            return { event: _.get(v, 'event'), msg: _.get(v, 'msg') }
        })
        assert.strict.deepEqual(r, [
            { event: 'runner', msg: 'start' },
            { event: 'monitor-memory', msg: 'usage-high' },
            { event: 'crash', msg: 'db connection' },
        ])
    })

    it('重複clear回傳同一Promise(冪等)', async function() {

        let log = WSyslog({ fdLog, interval: 'day' })
        log.info({ event: 'idem', msg: 'x' })

        let p1 = log.clear()
        let p2 = log.clear()
        assert.strict.equal(p1, p2)

        await p1

        //clear之後再呼叫依然回傳同一Promise
        let p3 = log.clear()
        assert.strict.equal(p1, p3)
    })

    for (let [label, mode] of [['opt.timeLimit之存取器', 'getter'], ['opt.funLog', 'funLog']]) {
        it(`R9: 讀取clear之opt期間(${label})再呼叫clear()者取得同一Promise且會resolve, 只收尾一次, 採用外層之timeLimit`, async function() {

            getOptReader.resetWarned() //警告每行程只一次, 清除後funLog案才確定被呼叫
            let log = WSyslog({ fdLog, interval: 'day' })
            log.info({ event: 'reenter', msg: 'x' })
            let lines = []
            let consoleError = console.error
            console.error = (...args) => lines.push(args)
            let inner = []
            let reenter = () => inner.push(log.clear({ timeLimit: 1 })) //內層之1毫秒不得生效
            let opt = null
            if (mode === 'getter') {
                opt = {
                    get timeLimit() {
                        reenter()
                        return 60000
                    },
                }
            }
            else {
                opt = { timeLimit: 'bad', debug: true, funLog: reenter }
            }
            try {
                let outer = log.clear(opt)
                assert.strict.equal(inner.length, 1, '前提: 內層須恰被呼叫一次')
                assert.strict.equal(inner[0], outer, '須為同一Promise')
                //修前內層取得之Promise永不resolve, 故以計時器為上限而非直接等待
                let guard = null
                let r = await Promise.race([inner[0].then(() => 'resolved'), new Promise((resolve) => {
                    guard = setTimeout(() => resolve('pending'), 30000)
                })])
                clearTimeout(guard)
                assert.strict.equal(r, 'resolved')
            }
            finally {
                console.error = consoleError
            }
            assert.strict.deepEqual(lines, [], '不得經逾時分支')
        })
    }

    it('子程序寫300筆log後clear, 行程自然退出且無漏筆', async function() {

        let { code, killed, stderr, ms } = await runNode([fpFxExit, fdLogChild, '1', '300'])

        assert.strict.equal(killed, false, `子程序應自行結束(未於90秒內退出), 實測${ms}ms, stderr=${stderr}`)
        assert.strict.equal(code, 0, `子程序應exit 0, 實得code=${code}, stderr=${stderr}`)
        //判準不看牆鐘秒數(受機器負載影響), 看完成路徑(同unit-lifecycle之R9): clear卡住時只能由逾時分支(預設60000ms)結束, 該分支必於stderr印'w-syslog clear: timeout'
        assert.ok(!stderr.includes('w-syslog clear: timeout'), `clear經逾時分支結束(卡住, ${ms}ms): ${stderr}`)
        assert.strict.equal(countLogLines(`${fdLogChild}_0`), 300, `應有300筆log, stderr=${stderr}`)
    })

    it('壓測: 10實例各寫300筆後逐一clear, 行程自然退出且無漏筆', async function() {

        let { code, killed, stderr } = await runNode([fpFxExit, fdLogStress, '10', '300'])

        assert.strict.equal(killed, false, `子程序應自行結束(未於90秒內退出), stderr=${stderr}`)
        assert.strict.equal(code, 0, `子程序應exit 0, 實得code=${code}, stderr=${stderr}`)
        assert.ok(!stderr.includes('w-syslog clear: timeout'), `clear經逾時分支結束(卡住): ${stderr}`)
        //每實例僅300筆, 相依之end()10秒上限不是此量級之限制, 故不比照R9、R10略過筆數
        for (let i = 0; i < 10; i++) {
            assert.strict.equal(countLogLines(`${fdLogStress}_${i}`), 300, `實例${i}應有300筆log, stderr=${stderr}`)
        }
    })

    //R8規則四: 自呼叫clear起, log方法不寫出、不終止宿主, 首次以stderr一列與一次writeError告知

    it('clear 之後(已完成)再寫log: 行程不終止, 該筆不寫出, stderr只告知一次', async function() {

        let { code, killed, stderr } = await runNode([fpFxAfter, fdLogAfter])

        assert.strict.equal(killed, false, `子程序應自行結束而非被逾時終止, stderr=${stderr}`)
        assert.strict.equal(code, 0, stderr)
        assert.strict.equal(stderr.split(MSG_AFTER_CLEAR).length - 1, 1, `stderr應恰有一次告知, 實得: ${stderr}`)
        assert.ok(!stderr.includes('the worker has exited'), stderr)
        assert.strict.equal(countLogLines(fdLogAfter), 1, '只有clear之前之一筆')
    })

    it('clear 之後(進行中與已完成)各等級之log皆不寫出, 只發一次writeError, 未啟用之等級不告知, 統計照計', async function() {

        let log = WSyslog({ fdLog: fdLogAfter2, interval: 'day' })
        let errs = []
        log.on('writeError', (err) => errs.push(err.message))
        log.info({ event: 'a', msg: 'before' })

        let pm = log.clear()
        log.debug({ event: 'b', msg: 'pending debug' })
        assert.strict.deepEqual(errs, [], '預設未啟用之等級本就不寫出, 不告知')
        log.error({ event: 'b', msg: 'pending error' })
        await pm
        log.warn({ event: 'c', msg: 'after' })
        log.fatal({ event: 'c', msg: 'after' })
        await w.delay(300)

        assert.strict.deepEqual(errs, [MSG_AFTER_CLEAR])
        assert.strict.equal(countLogLines(fdLogAfter2), 1)
        let c = log.getStats().count
        assert.strict.deepEqual([c.info, c.error, c.warn, c.fatal], [1, 1, 1, 1])
    })

    it('clear 之後, writeError之監聽器拋錯或再寫log者, 不影響宿主亦不重入', async function() {

        let log = WSyslog({ fdLog: fdLogAfter2, interval: 'day' })
        let n = 0
        log.on('writeError', () => {
            n++
            log.error({ event: 'again', msg: 'x' })
            throw new Error('listener')
        })
        await log.clear()
        log.error({ event: 'c', msg: 'after' })
        log.error({ event: 'c', msg: 'after' })
        await w.delay(100)

        assert.strict.equal(n, 1)
    })

})
