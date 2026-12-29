import fs from 'fs'
import path from 'path'
import assert from 'assert'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import kit from './tools/kit.mjs'
import WSyslog from '../src/WSyslog.mjs'


//WSyslog與clear之opt鍵一律經wsemi getOptReader讀取(規則帳本R24; 輸入參數之檢測機制V4丙、V11、K3與其例外、第660行〈寫入或刪除目標之路徑opt比照〉):
//嚴格鍵fdLog(寫入與刪除目標)、timeZone(決定切檔邊界與檔名)、numKeep(決定刪檔時機)給了而無效即同步拋錯(V19固定訊息、不帶輸入值), 先於任何寫入;
//一般鍵interval、clear之timeLimit給了而非預期者視為未給而改用預設, opt.debug為true時警告; opt須為一般物件且只讀自有屬性, WSyslog讀嚴格鍵故拒非一般物件之opt
//會以預設'./_logs'寫入工作目錄之案(fdLog無效、opt非一般物件、未給fdLog)一律於子程序以夾具資料夾為工作目錄執行, 修前版本之寫入亦落在夾具內


let fdRoot = kit.fdTmp('unit-opt')

let MSG_OPT = 'invalid opt: must be a readable object'
let MSG_FD = 'invalid opt.fdLog: must be a non-empty string'
let MSG_FD_NUL = 'invalid opt.fdLog: must not contain a NUL character'
let MSG_TZ = `invalid opt.timeZone: must be an IANA time zone name on this runtime, e.g. 'Asia/Taipei'`
let MSG_NK = 'invalid opt.numKeep: must be a positive integer'
let WARN_IV = `[w-syslog WSyslog] invalid opt.interval: must be one of 'day', 'hr', using default 'day'`
let WARN_TL = '[w-syslog clear] invalid opt.timeLimit: must be an integer from 1 to 2147483647, using default 60000'

let reDay = /^\d{4}-\d{2}-\d{2}\.log$/
let reHr = /^\d{4}-\d{2}-\d{2}T\d{2}\.log$/


//label, 案例標籤(輸入可能為已撤銷之Proxy等讀取即拋錯之值, 失敗時回固定字串)
let label = (v) => {
    try {
        if (typeof v === 'string') {
            return JSON.stringify(v)
        }
        if (typeof v === 'bigint') {
            return `${v}n`
        }
        if (typeof v === 'symbol') {
            return 'Symbol'
        }
        if (typeof v === 'function') {
            return 'function'
        }
        if (Array.isArray(v)) {
            return `array(${v.length})`
        }
        if (Buffer.isBuffer(v)) {
            return 'Buffer'
        }
        if (v instanceof String) {
            return 'String object'
        }
        if (v instanceof Number) {
            return 'Number object'
        }
        if (v !== null && typeof v === 'object') {
            return 'object'
        }
        return String(v)
    }
    catch (err) {
        return '(unreadable)'
    }
}


//子程序共用之定義: label與讀取即拋錯之值
let childCommon = `import fs from 'fs'
let { default: WSyslog } = await import(${JSON.stringify(kit.urlSrcWSyslog)})
let label = ${label.toString()}
let revoked = () => {
    let p = Proxy.revocable({}, {})
    p.revoke()
    return p.proxy
}
`


//create.mjs, argv: group; 工作目錄為夾具資料夾; 逐案建立logger(成功者寫一筆並clear), 記錄是否拋錯、訊息、工作目錄內新增之項目(記錄後刪除, 使各案獨立)
let childCreate = `${childCommon}
class Foo {
    constructor() {
        this.fdLog = 'given'
    }
}
let protoTrap = () => new Proxy({}, {
    getPrototypeOf() {
        throw new Error('SECRET-THROWN')
    },
})
let groups = {
    fdLogStr: () => [5, 0, true, false, NaN, 10n, {}, [], ['given'], '', new String('given'), Buffer.from('given'), () => 'given', Symbol('given')].map((v) => [label(v), { fdLog: v }]),
    fdLogNul: () => ['given\\0', '\\0', 'SECRET\\0x'].map((v) => [label(v), { fdLog: v }]),
    optBad: () => [[], ['given'], 'given', '', 5, 0, true, false, () => {}, new Foo(), new Map([['fdLog', 'given']]), new Date(), Object.create({}), Object.create({ fdLog: 'given' }), revoked(), protoTrap()].map((v) => [label(v), v]),
    order: () => [['fdLog,timeZone,numKeep', { fdLog: '', timeZone: '', numKeep: 0 }]],
    absent: () => [['undefined', undefined], ['null', null], ['{}', {}], ['keys null', { fdLog: null, timeZone: null, numKeep: null, interval: null }], ['keys undefined', { fdLog: undefined, timeZone: undefined, numKeep: undefined, interval: undefined }]],
}
let out = []
for (let [lb, opt] of groups[process.argv[2]]()) {
    let before = fs.readdirSync('.')
    let r = { label: lb, threw: false, msg: '' }
    try {
        let log = WSyslog(opt)
        log.info({ event: 'probe', msg: 'x' })
        await log.clear()
    }
    catch (err) {
        r.threw = true
        try {
            r.msg = String(err.message)
        }
        catch (e) {
            r.msg = '(unreadable)'
        }
    }
    r.created = fs.readdirSync('.').filter((x) => !before.includes(x)).sort()
    for (let x of r.created) {
        fs.rmSync(x, { recursive: true, force: true })
    }
    out.push(r)
}
console.log('RESULT ' + JSON.stringify(out))
`


//pollute.mjs, 工作目錄為夾具資料夾; Object.prototype上暫置同名之鍵(只在WSyslog()呼叫期間, 呼叫後即移除), 驗證繼承之鍵不被讀取
let childPollute = `${childCommon}
let polluted = (props, fn) => {
    for (let k of Object.keys(props)) {
        Object.defineProperty(Object.prototype, k, { value: props[k], configurable: true, writable: true, enumerable: false })
    }
    try {
        return fn()
    }
    finally {
        for (let k of Object.keys(props)) {
            delete Object.prototype[k]
        }
    }
}
let out = {}

//a: 繼承之fdLog、interval不讀, 寫入預設'./_logs'之日檔
let logA = polluted({ fdLog: 'polluted', interval: 'hr' }, () => WSyslog({}))
logA.info({ event: 'probe', msg: 'a' })
await logA.clear()
out.a = { polluted: fs.existsSync('polluted'), files: fs.existsSync('_logs') ? fs.readdirSync('_logs').sort() : [] }

//b: 繼承之numKeep不讀, 手動清理不刪預置之3個舊檔
fs.mkdirSync('given-b', { recursive: true })
for (let i = 1; i <= 3; i++) {
    fs.writeFileSync('given-b/2020-01-0' + i + '.log', '')
}
let logB = polluted({ numKeep: 1 }, () => WSyslog({ fdLog: 'given-b' }))
logB.cleanLogs()
out.b = { seeds: fs.readdirSync('given-b').filter((fn) => fn.startsWith('2020-')).sort() }
await logB.clear()

//c: 繼承之timeZone(無效之時區名稱)不讀, 不拋錯
try {
    let logC = polluted({ timeZone: 'SECRET/Zone' }, () => WSyslog({ fdLog: 'given-c' }))
    await logC.clear()
    out.c = { threw: false }
}
catch (err) {
    out.c = { threw: true }
}

//d: 繼承之statsKeep、statsIgnoreEvents、debug、funLog不讀(interval之無效值亦因debug未讀而不警告)
let got = []
let logD = polluted({ statsKeep: 1, statsIgnoreEvents: ['e'], debug: true, funLog: (m) => got.push(m) }, () => WSyslog({ fdLog: 'given-d', interval: 'bad' }))
for (let i = 1; i <= 5; i++) {
    logD.error({ event: 'e', msg: 'm' + i })
}
let st = logD.getStats()
out.d = { recent: st.recent.length, errorCount: st.errorCount, warned: got.length }
await logD.clear()

console.log('RESULT ' + JSON.stringify(out))
`


//clearTl.mjs, argv: 夾具根; 逐案建立logger、寫5筆後立即clear(optClear)(worker尚未READY), 以攔截console.error判定是否走逾時分支(stderr註記'w-syslog clear: timeout')
let childClearTl = `${childCommon}
import path from 'path'
let root = process.argv[2]
let cases = [
    ['0', { timeLimit: 0 }],
    ['-1', { timeLimit: -1 }],
    ['1.5', { timeLimit: 1.5 }],
    ['"abc"', { timeLimit: 'abc' }],
    ['""', { timeLimit: '' }],
    ['3e9', { timeLimit: 3e9 }],
    ['2147483648', { timeLimit: 2147483648 }],
    ['Infinity', { timeLimit: Infinity }],
    ['"0x10"', { timeLimit: '0x10' }],
    ['true', { timeLimit: true }],
    ['{}', { timeLimit: {} }],
    ['[1]', { timeLimit: [1] }],
    ['Number object', { timeLimit: new Number(5) }],
    ['Symbol', { timeLimit: Symbol('t') }],
    ['null', { timeLimit: null }],
    ['undefined', { timeLimit: undefined }],
    ['opt inherit 1', Object.create({ timeLimit: 1 })],
    ['opt string', 'abc'],
    ['opt array', [1]],
    ['opt revoked', revoked()],
    ['2147483647', { timeLimit: 2147483647 }],
    ['"60000"', { timeLimit: '60000' }],
    ['short 1', { timeLimit: 1 }],
    ['short "1"', { timeLimit: '1' }],
    ['short " 1 "', { timeLimit: ' 1 ' }],
]
let errs = []
console.error = (...a) => {
    errs.push(a.map((x) => String(x)).join(' '))
}
let out = []
let i = 0
for (let [lb, optClear] of cases) {
    i++
    let log = WSyslog({ fdLog: path.join(root, 'tl-' + i), interval: 'day' })
    for (let k = 0; k < 5; k++) {
        log.info({ event: 'tl', msg: 'm' + k })
    }
    errs = []
    let r = { label: lb, threw: false }
    try {
        await log.clear(optClear)
    }
    catch (err) {
        r.threw = true
        await log.clear()
    }
    r.timedOut = errs.some((s) => s.includes('w-syslog clear: timeout'))
    out.push(r)
}
console.log('RESULT ' + JSON.stringify(out))
`


//runChild, 以子程序執行夾具腳本(工作目錄為fdRoot下之cwdName), 回傳RESULT之JSON
let runChild = async (fn, args, cwdName, timeout) => {
    let cwd = path.join(fdRoot, cwdName)
    fs.mkdirSync(cwd, { recursive: true })
    let r = await kit.runNode([path.join(fdRoot, fn), ...args], { cwd, timeout })
    assert.strict.equal(r.killed, false, `子程序須於時限內自行結束(不留worker或計時器): ${r.stderr}`)
    assert.strict.equal(r.code, 0, `子程序須正常結束: ${r.stderr}`)
    let m = r.stdout.match(/^RESULT (.*)$/m)
    assert.ok(m, `子程序須印出RESULT: ${r.stdout}`)
    return JSON.parse(m[1])
}


//logs, 本檔於本行程建立之logger, afterEach一律clear(冪等); 修前版本不拋錯時建立之logger亦於此收尾
let logs = []

//tryCreate, 建立logger, 回傳{ log, err }
let tryCreate = (opt) => {
    try {
        let log = WSyslog(opt)
        logs.push(log)
        return { log, err: null }
    }
    catch (err) {
        return { log: null, err }
    }
}

//getterOpt, opt之key為讀取即拋錯之存取器(每次讀取計次)
let getterOpt = (base, key, reads) => {
    let o = { ...base }
    Object.defineProperty(o, key, {
        get() {
            reads[key] = (reads[key] || 0) + 1
            throw new Error('SECRET-THROWN')
        },
        enumerable: true,
    })
    return o
}

//seed, 於資料夾預置day命名之舊檔2020-01-01~2020-01-n
let seed = (fd, n) => {
    fs.mkdirSync(fd, { recursive: true })
    for (let i = 1; i <= n; i++) {
        fs.writeFileSync(path.join(fd, `2020-01-${String(i).padStart(2, '0')}.log`), '')
    }
}
let listSeed = (fd) => fs.readdirSync(fd).filter((fn) => fn.startsWith('2020-')).sort()


describe('WSyslog opt(R24)', function() {

    before(function() {
        kit.rmrf(fdRoot)
        fs.mkdirSync(fdRoot, { recursive: true })
        fs.writeFileSync(path.join(fdRoot, 'create.mjs'), childCreate)
        fs.writeFileSync(path.join(fdRoot, 'pollute.mjs'), childPollute)
        fs.writeFileSync(path.join(fdRoot, 'clearTl.mjs'), childClearTl)
    })

    afterEach(async function() {
        let ls = logs
        logs = []
        for (let log of ls) {
            await log.clear()
        }
        getOptReader.resetWarned()
    })

    after(function() {
        kit.rmrf(fdRoot)
    })

    it('R24(第660行): opt.fdLog給了而非原始字串、空字串、讀取拋錯即同步拋V19固定訊息, 先於任何寫入(工作目錄不出現預設之_logs), 不改用預設', async function() {
        let rs = await runChild('create.mjs', ['fdLogStr'], 'c-fdlog')
        assert.strict.equal(rs.length, 14)
        for (let r of rs) {
            assert.ok(r.threw, `fdLog[${r.label}]須拋錯`)
            assert.strict.equal(r.msg, MSG_FD, `fdLog[${r.label}]之訊息`)
            assert.strict.deepEqual(r.created, [], `fdLog[${r.label}]不得建立任何資料夾或檔案`)
        }
    })

    it('R24(第660行): opt.fdLog含NUL字元即同步拋V19固定訊息(不帶輸入值), 先於任何寫入', async function() {
        let rs = await runChild('create.mjs', ['fdLogNul'], 'c-fdnul')
        assert.strict.equal(rs.length, 3)
        for (let r of rs) {
            assert.ok(r.threw, `fdLog[${r.label}]須拋錯`)
            assert.strict.equal(r.msg, MSG_FD_NUL, `fdLog[${r.label}]之訊息`)
            assert.ok(!r.msg.includes('SECRET') && !r.msg.includes('given'), '訊息不得含輸入值')
            assert.strict.deepEqual(r.created, [], `fdLog[${r.label}]不得建立任何資料夾或檔案`)
        }
    })

    it('R24(V4丙): opt給了而非一般物件(陣列、字串、數字、布林、函數、類別實例、Map、Date、原型為他物件者)或不可讀(已撤銷之Proxy、getPrototypeOf陷阱拋錯)即同步拋錯, 先於任何寫入', async function() {
        let rs = await runChild('create.mjs', ['optBad'], 'c-opt')
        assert.strict.equal(rs.length, 16)
        for (let r of rs) {
            assert.ok(r.threw, `opt[${r.label}]須拋錯`)
            assert.strict.equal(r.msg, MSG_OPT, `opt[${r.label}]之訊息`)
            assert.strict.deepEqual(r.created, [], `opt[${r.label}]不得建立任何資料夾或檔案`)
        }
    })

    it('R24: 多個嚴格鍵皆無效時依fdLog、timeZone、numKeep之序, 先拋fdLog之訊息', async function() {
        let rs = await runChild('create.mjs', ['order'], 'c-order')
        assert.strict.deepEqual(rs.map((r) => [r.threw, r.msg, r.created]), [[true, MSG_FD, []]])
        let fd = path.join(fdRoot, 'order-tz')
        let { err } = tryCreate({ fdLog: fd, timeZone: '', numKeep: 0 })
        assert.ok(err !== null && err.message === MSG_TZ, `fdLog有效時先拋timeZone之訊息: ${err && err.message}`)
        assert.ok(!fs.existsSync(fd), '不得建立fdLog')
    })

    it('R24(K3、V5): opt未給(undefined、null)、opt為{}、各鍵為undefined或null時皆取預設(寫入工作目錄之_logs), 不拋錯', async function() {
        let rs = await runChild('create.mjs', ['absent'], 'c-absent')
        assert.strict.equal(rs.length, 5)
        for (let r of rs) {
            assert.ok(!r.threw, `opt[${r.label}]不得拋錯: ${r.msg}`)
            assert.strict.deepEqual(r.created, ['_logs'], `opt[${r.label}]寫入預設之_logs`)
        }
    })

    it('R24: opt.timeZone給了而非有效時區名稱(非原始字串、空字串、無效名稱、含NUL)即同步拋V19固定訊息(不帶輸入值), 先於建立fdLog, 不改用系統時區', function() {
        // eslint-disable-next-line no-new-wrappers
        let bads = [123, 0, true, {}, [], ['UTC'], '', ' ', new String('UTC'), 'Asia/Taipe', 'UTC+8', 'SECRET/Zone', 'UTC\0', 10n, Symbol('UTC'), () => 'UTC']
        bads.forEach((v, i) => {
            let fd = path.join(fdRoot, `tz-bad-${i}`)
            let { err } = tryCreate({ fdLog: fd, timeZone: v })
            assert.ok(err !== null, `timeZone[${label(v)}]須拋錯`)
            assert.strict.equal(err.message, MSG_TZ, `timeZone[${label(v)}]之訊息`)
            assert.ok(!err.message.includes('Taipe]') && !err.message.includes('SECRET') && !err.message.includes('UTC+8'), '訊息不得含輸入值')
            assert.ok(!fs.existsSync(fd), `timeZone[${label(v)}]不得建立fdLog`)
        })
    })

    it('R24: opt.numKeep給了而非正整數(0、負數、小數、非十進位字串、Infinity、超出安全整數、非數字)即同步拋V19固定訊息(不帶輸入值), 先於建立fdLog與任何刪檔, 不改用預設', async function() {
        // eslint-disable-next-line no-new-wrappers
        let bads = [0, -1, 1.5, -0, '0', '-1', '1.5', 'abc', 'SECRET', '', ' ', '0x10', '0b11', '1,000', Infinity, -Infinity, NaN, 2 ** 53, 1e21, '9007199254740993', true, false, {}, [], [2], 10n, new Number(2), new String('2'), Symbol('2'), () => 2]
        bads.forEach((v, i) => {
            let fd = path.join(fdRoot, `nk-bad-${i}`)
            let { err } = tryCreate({ fdLog: fd, numKeep: v })
            assert.ok(err !== null, `numKeep[${label(v)}]須拋錯`)
            assert.strict.equal(err.message, MSG_NK, `numKeep[${label(v)}]之訊息`)
            assert.ok(!err.message.includes('SECRET'), '訊息不得含輸入值')
            assert.ok(!fs.existsSync(fd), `numKeep[${label(v)}]不得建立fdLog`)
        })
        //拋錯者不刪檔: 已存在之資料夾內之舊檔於其後之事件迴圈輪次仍全部保留
        let fd = path.join(fdRoot, 'nk-bad-seed')
        seed(fd, 5)
        let { err } = tryCreate({ fdLog: fd, numKeep: Infinity })
        assert.ok(err !== null && err.message === MSG_NK)
        await new Promise((resolve) => setImmediate(resolve))
        assert.strict.equal(listSeed(fd).length, 5, '拋錯者不得刪檔')
    })

    it('R24(K4): opt.numKeep之有效值(正整數與其十進位數字字串, 含前後空白、正號、.0、科學記號)轉為數值使用, 依其值保留最新之檔(有效輸入行為不變)', async function() {
        let cases = [[1, 1], [2, 2], ['2', 2], [' 2 ', 2], ['+2', 2], ['2.0', 2], ['2e0', 2], ['1e1', 10], ['12', 12], [13, 12]]
        for (let [i, [v, n]] of cases.entries()) {
            let fd = path.join(fdRoot, `nk-ok-${i}`)
            seed(fd, 12)
            let { log, err } = tryCreate({ fdLog: fd, numKeep: v, interval: 'day' })
            assert.strict.equal(err, null, `numKeep[${label(v)}]不得拋錯`)
            log.cleanLogs() //同步清理(worker尚未建立今日之檔)
            let want = Array.from({ length: 12 }, (_, k) => `2020-01-${String(k + 1).padStart(2, '0')}.log`).slice(12 - n)
            assert.strict.deepEqual(listSeed(fd), want, `numKeep[${label(v)}]須保留最新之${n}個檔`)
            await log.clear()
        }
    })

    it('R24(V11、K9): 嚴格鍵(fdLog、timeZone、numKeep)讀取拋錯即同步拋該鍵之V19訊息(不含拋出之內容), 每鍵只取一次, 先於建立fdLog', function() {
        for (let [key, msg] of [['fdLog', MSG_FD], ['timeZone', MSG_TZ], ['numKeep', MSG_NK]]) {
            let reads = {}
            let fd = path.join(fdRoot, `getter-${key}`)
            let { err } = tryCreate(getterOpt({ fdLog: fd }, key, reads))
            assert.ok(err !== null, `${key}讀取拋錯須拋錯`)
            assert.strict.equal(err.message, msg, `${key}之訊息`)
            assert.ok(!err.message.includes('SECRET'), '訊息不得含拋出之內容')
            assert.strict.equal(reads[key], 1, `${key}只取一次`)
            assert.ok(!fs.existsSync(fd), `${key}讀取拋錯不得建立fdLog`)
        }
    })

    it('R24規則二(V11): opt.debug、opt.funLog晚於全部業務鍵讀取, 各鍵只取一次(WSyslog與clear; 嚴格鍵無效而拋錯者亦同)', async function() {
        //traceOpt, 以存取器記錄讀取順序之opt
        let traceOpt = (o, seq) => {
            let r = {}
            for (let k of Object.keys(o)) {
                Object.defineProperty(r, k, {
                    enumerable: true,
                    get() {
                        seq.push(k)
                        return o[k]
                    },
                })
            }
            return r
        }
        let keys = ['fdLog', 'timeZone', 'numKeep', 'interval', 'statsKeep', 'statsIgnoreEvents', 'debug', 'funLog']
        let fd = path.join(fdRoot, 'read-order')
        //鍵之宣告順序刻意相反, 使讀取順序只取決於被測函數
        let vals = { funLog: () => {}, debug: true, statsIgnoreEvents: [], statsKeep: 3, interval: 'day', numKeep: 5, timeZone: 'UTC', fdLog: fd }

        let seq = []
        let { log, err } = tryCreate(traceOpt(vals, seq))
        assert.strict.equal(err, null)
        assert.strict.deepEqual(seq, keys)

        let seqBad = []
        let r = tryCreate(traceOpt({ ...vals, fdLog: '' }, seqBad))
        assert.ok(r.err !== null && r.err.message === MSG_FD)
        assert.strict.deepEqual(seqBad, keys)

        let seqClear = []
        await log.clear(traceOpt({ funLog: () => {}, debug: true, timeLimit: 60000 }, seqClear))
        assert.strict.deepEqual(seqClear, ['timeLimit', 'debug', 'funLog'])
    })

    it('R24: 嚴格鍵之拒收先於一般鍵之警告: numKeep無效時即使interval、statsKeep亦無效且debug為true, 亦不輸出任何警告', function() {
        let got = []
        let fd = path.join(fdRoot, 'strict-first')
        let { err } = tryCreate({ fdLog: fd, numKeep: 0, interval: 'bad', statsKeep: 'bad', debug: true, funLog: (m) => got.push(m) })
        assert.ok(err !== null && err.message === MSG_NK, `須拋numKeep之訊息: ${err && err.message}`)
        assert.strict.deepEqual(got, [], '拋錯前不得輸出警告')
        assert.ok(!fs.existsSync(fd))
    })

    it('R24(K3、K9): opt.interval給了而非day、hr(或讀取拋錯)時視為未給而以day分檔, opt.debug為true時警告一次且不含傳入之值; day、hr、null不警告', async function() {
        // eslint-disable-next-line no-new-wrappers
        let bads = ['hour', 'HR', 'Day', 'SECRET', '', 'day ', 5, true, {}, ['hr'], new String('hr'), Symbol('hr')]
        let cases = bads.map((v) => [label(v), { interval: v }, reDay, 'invalid'])
        let reads = {}
        cases.push(['getter-throws', getterOpt({}, 'interval', reads), reDay, 'unreadable'])
        cases.push(['"hr"', { interval: 'hr' }, reHr, null], ['"day"', { interval: 'day' }, reDay, null], ['null', { interval: null }, reDay, null])
        for (let [i, [lb, o, re, reason]] of cases.entries()) {
            getOptReader.resetWarned()
            let got = []
            let fd = path.join(fdRoot, `iv-${i}`)
            let opt = Object.assign(o, { fdLog: fd, timeZone: 'UTC', debug: true, funLog: (msg, info) => got.push({ msg, info }) })
            let { log, err } = tryCreate(opt)
            assert.strict.equal(err, null, `interval[${lb}]不得拋錯`)
            log.info({ event: 'iv', msg: 'x' })
            await log.clear()
            let files = fs.readdirSync(fd)
            assert.ok(files.length === 1 && re.test(files[0]), `interval[${lb}]之分檔: ${JSON.stringify(files)}`)
            if (reason === null) {
                assert.strict.deepEqual(got, [], `interval[${lb}]不警告`)
            }
            else {
                assert.strict.deepEqual(got.map((g) => g.msg), [WARN_IV], `interval[${lb}]之警告`)
                assert.ok(got[0].info.reason === reason && got[0].info.fn === 'w-syslog WSyslog' && got[0].info.key === 'interval')
                assert.ok(!JSON.stringify(got).includes('SECRET'), '警告不得含傳入之值或拋出之內容')
            }
        }
        assert.strict.equal(reads.interval, 1, 'interval只取一次')
    })

    it('R24規則二: 無效選項之警告每個行程同一鍵只輸出一次, 跨實例、跨funLog合計; 不同鍵與clear之timeLimit各計', async function() {
        let got = [[], [], []]
        let mkOpt = (i, o) => ({ fdLog: path.join(fdRoot, `once-${i}`), timeZone: 'UTC', debug: true, funLog: (msg, info) => got[i].push(info.key), ...o })
        let log0 = tryCreate(mkOpt(0, { interval: 'bad' })).log
        let log1 = tryCreate(mkOpt(1, { interval: 'bad', statsKeep: -1 })).log
        assert.strict.deepEqual(got, [['interval'], ['statsKeep'], []])
        let cs = []
        for (let log of [log0, log1]) {
            await log.clear({ timeLimit: 'bad', debug: true, funLog: (msg, info) => cs.push(info.key) })
        }
        assert.strict.deepEqual(cs, ['timeLimit'])
    })

    it('R24(V4丙): 繼承之鍵(Object.prototype上之fdLog、interval、numKeep、timeZone、statsKeep、statsIgnoreEvents、debug、funLog)一律不讀而視為未給', async function() {
        let r = await runChild('pollute.mjs', [], 'c-pollute')
        assert.strict.equal(r.a.polluted, false, '繼承之fdLog不讀')
        assert.ok(r.a.files.length === 1 && reDay.test(r.a.files[0]), `繼承之interval不讀, 寫入預設fdLog之日檔: ${JSON.stringify(r.a.files)}`)
        assert.strict.deepEqual(r.b.seeds, ['2020-01-01.log', '2020-01-02.log', '2020-01-03.log'], '繼承之numKeep不讀, 不刪檔')
        assert.strict.deepEqual(r.c, { threw: false }, '繼承之timeZone不讀')
        assert.strict.deepEqual(r.d, { recent: 3, errorCount: 5, warned: 0 }, '繼承之statsKeep、statsIgnoreEvents、debug、funLog不讀')
    })

    it('R24(K3、K4、V4): clear之opt.timeLimit給了而非1~2147483647之整數(含超出範圍、讀取不到)或clear之opt非一般物件時改用預設60000而不走逾時分支; 有效之1與數字字串"1"、" 1 "照用(逾時分支)', async function() {
        let rs = await runChild('clearTl.mjs', [path.join(fdRoot, 'c-tl-logs')], 'c-tl', 170000)
        assert.strict.equal(rs.length, 25)
        for (let r of rs) {
            assert.strict.equal(r.threw, false, `timeLimit[${r.label}]clear不得拋錯`)
            let short = r.label.startsWith('short ')
            assert.strict.equal(r.timedOut, short, short ? `timeLimit[${r.label}]為有效之1毫秒, 須走逾時分支` : `timeLimit[${r.label}]須改用預設或照用其值, 不得於1毫秒級逾時`)
        }
    })

    it('R24(K3、K9): clear之opt.debug為true時, 非預期或讀取拋錯之timeLimit警告一次且不含傳入之值; 有效值與未給不警告', async function() {
        let got = []
        let funLog = (msg, info) => got.push({ msg, info })
        let { log: log1 } = tryCreate({ fdLog: path.join(fdRoot, 'tl-warn-1'), interval: 'day' })
        await log1.clear({ timeLimit: 'SECRET', debug: true, funLog })
        assert.strict.deepEqual(got.map((g) => g.msg), [WARN_TL])
        assert.ok(got[0].info.reason === 'invalid' && got[0].info.fn === 'w-syslog clear' && got[0].info.key === 'timeLimit')
        assert.ok(!JSON.stringify(got).includes('SECRET'), '警告不得含傳入之值')

        getOptReader.resetWarned()
        got = []
        let reads = {}
        let { log: log2 } = tryCreate({ fdLog: path.join(fdRoot, 'tl-warn-2'), interval: 'day' })
        await log2.clear(getterOpt({ debug: true, funLog }, 'timeLimit', reads))
        assert.strict.deepEqual(got.map((g) => [g.msg, g.info.reason]), [[WARN_TL, 'unreadable']])
        assert.strict.equal(reads.timeLimit, 1, 'timeLimit只取一次')

        getOptReader.resetWarned()
        got = []
        let { log: log3 } = tryCreate({ fdLog: path.join(fdRoot, 'tl-warn-3'), interval: 'day' })
        await log3.clear({ timeLimit: '60000', debug: true, funLog })
        let { log: log4 } = tryCreate({ fdLog: path.join(fdRoot, 'tl-warn-4'), interval: 'day' })
        await log4.clear({ debug: true, funLog })
        assert.strict.deepEqual(got, [], '有效值與未給不警告')
    })

})
