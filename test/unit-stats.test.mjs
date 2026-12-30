import fs from 'fs'
import path from 'path'
import vm from 'vm'
import assert from 'assert'
import getOptReader from 'wsemi/src/getOptReader.mjs'
import kit from './tools/kit.mjs'
import WSyslog from '../src/WSyslog.mjs'


//本輪統計getStats/resetStats(規則帳本R23)
//統計只存於記憶體、與寫檔無關: 各等級呼叫次數、fatal/error依event之次數、最近N則fatal/error紀錄; 不改變既有之寫出與事件
//opt.statsKeep、opt.statsIgnoreEvents依輸入參數之檢測機制K3: 給了而非預期者視為未給、改用預設, opt.debug為true時另警告(不含傳入之值)
//getStats輸出之msg與event依診斷輸出與遮罩D3先遮憑證再截斷(D4: 有界、永不拋錯)


let fdRoot = kit.fdTmp('unit-stats')
let levels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace']
let zeroCount = { fatal: 0, error: 0, warn: 0, info: 0, debug: 0, trace: 0 }

//logs, 本案建立之logger, afterEach一律clear(冪等)
let logs = []

//mkRaw, 以給定之opt原物件建立logger(opt含存取器時不可展開複製, 以免展開時即觸發存取器)
let mkRaw = (opt) => {
    let log = WSyslog(opt)
    logs.push(log)
    return log
}

//mk, 建立logger(各案專用fdLog, UTC日檔)
let mk = (name, opt = {}) => {
    let fdLog = path.join(fdRoot, name)
    let log = mkRaw({ fdLog, interval: 'day', timeZone: 'UTC', ...opt })
    return { log, fdLog }
}

//use, 建立logger、執行fn(log)後立即clear(表驅動案逐值建立, 不讓數十個worker同時存活)
let use = async (name, opt, fn) => {
    let { log, fdLog } = mk(name, opt)
    try {
        return await fn(log, fdLog)
    }
    finally {
        await log.clear()
    }
}

//errs, 對log呼叫n次error, msg為`${prefix}${i}`
let errs = (log, n, prefix = 'm', event = 'e') => {
    for (let i = 1; i <= n; i++) {
        log.error({ event, msg: `${prefix}${i}` })
    }
}

//lone, 字串是否含孤立之代理碼元
let lone = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s)

//boom, 拋錯(供存取器使用)
let boom = (m) => {
    throw new Error(m)
}

//label, 組案名用之值描述(不可讀之值回固定字串, 不拋錯)
let label = (v) => {
    try {
        return typeof v === 'bigint' ? `${v}n` : (typeof v === 'symbol' ? 'Symbol' : (typeof v === 'function' ? 'function' : JSON.stringify(v)))
    }
    catch (err) {
        return '(unreadable)'
    }
}


describe('WSyslog 本輪統計(getStats、resetStats)', function() {
    this.timeout(120000)

    //本檔於同一行程建立數十個logger(逐案驗opt), pino每個transport於process掛exit監聽, 超過預設10個即印MaxListenersExceededWarning; 測試期間放寬並於結束還原
    let maxListeners = process.getMaxListeners()

    before(function() {
        process.setMaxListeners(maxListeners + 200)
        kit.rmrf(fdRoot)
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    afterEach(async function() {
        await Promise.all(logs.map((log) => log.clear()))
        logs = []
    })

    after(function() {
        process.setMaxListeners(maxListeners)
        kit.rmrf(fdRoot)
    })

    it('R23: 建立後尚未記錄時為全零快照, startTime為建立時之毫秒時間戳', function() {
        let t0 = Date.now()
        let { log } = mk('zero')
        let t1 = Date.now()
        let st = log.getStats()
        assert.ok(st.startTime >= t0 && st.startTime <= t1, `startTime須為建立時之時間: ${st.startTime}`)
        assert.strict.deepEqual(st, {
            startTime: st.startTime,
            count: zeroCount,
            errorCount: 0,
            errorByEvent: {},
            recent: [],
        })
    })

    it('R23: count為各等級方法之呼叫次數(含pino預設即濾除而不寫出之debug、trace), errorCount為fatal與error之次數, 不含warn', async function() {
        let { log, fdLog } = mk('count')
        let n = { fatal: 1, error: 2, warn: 3, info: 4, debug: 5, trace: 6 }
        for (let k of levels) {
            for (let i = 0; i < n[k]; i++) {
                log[k]({ event: 'c', msg: `${k}-${i}` })
            }
        }
        let st = log.getStats()
        assert.strict.deepEqual(st.count, n)
        assert.strict.equal(st.errorCount, 3, 'errorCount為fatal+error, 不含warn')
        await log.clear()
        //debug、trace被pino濾除(預設level info)不寫出, 但仍計入count
        let rows = kit.readLog(fdLog).rows
        assert.strict.equal(rows.length, 1 + 2 + 3 + 4)
        assert.strict.deepEqual(log.getStats().count, n, 'clear之後統計不變')
    })

    it('R23: errorByEvent依event計fatal與error之次數(不計warn、info), 無event(字串、物件無event、event非字串)之鍵為空字串', function() {
        let { log } = mk('byEvent')
        log.error({ event: 'a', msg: '1' })
        log.error({ event: 'a', msg: '2' })
        log.fatal({ event: 'a', msg: '3' })
        log.error({ event: 'b', msg: '4' })
        log.warn({ event: 'a', msg: '5' })
        log.info({ event: 'c', msg: '6' })
        log.error('plain string')
        log.error({ msg: 'no-event' })
        log.error({ event: 7, msg: 'event-not-string' })
        let st = log.getStats()
        assert.strict.deepEqual(st.errorByEvent, { 'a': 3, 'b': 1, '': 3 })
        assert.strict.equal(st.errorCount, 7)
    })

    it('R23: recent為最近statsKeep則(預設3)fatal/error紀錄, 由舊至新, 不含warn、info, 每則為{ level, event, msg, time }', function() {
        let { log } = mk('recent')
        let t0 = Date.now()
        log.error({ event: 'e1', msg: 'm1' })
        log.warn({ event: 'w', msg: 'not-in-recent' })
        log.error({ event: 'e2', msg: 'm2' })
        log.fatal({ event: 'e3', msg: 'm3' })
        log.error({ event: 'e4', msg: 'm4' })
        log.info({ event: 'i', msg: 'not-in-recent' })
        let t1 = Date.now()
        let st = log.getStats()
        assert.strict.deepEqual(st.recent.map((r) => [r.level, r.event, r.msg]), [
            ['error', 'e2', 'm2'],
            ['fatal', 'e3', 'm3'],
            ['error', 'e4', 'm4'],
        ])
        for (let r of st.recent) {
            assert.strict.deepEqual(Object.keys(r).sort(), ['event', 'level', 'msg', 'time'])
            assert.ok(Number.isSafeInteger(r.time) && r.time >= t0 && r.time <= t1, `time須為呼叫時之毫秒時間戳: ${r.time}`)
        }
        assert.strict.equal(st.errorCount, 4, 'errorCount不受recent上限影響')
    })

    it('R23: opt.statsKeep為有效整數(含數字字串、科學記號、前後空白)時依其值保留, 邊界0與1000有效, 0代表recent不保留內容而計數照常', async function() {
        for (let [v, n] of [[1, 1], [5, 5], ['2', 2], ['+2', 2], [' 4 ', 4], ['1e1', 10], ['1.0', 1], [0, 0], ['0', 0], ['-0', 0], [1000, 12], ['1000', 12]]) {
            await use('keep-valid', { statsKeep: v }, (log) => {
                errs(log, 12)
                let st = log.getStats()
                let want = Math.min(n, 12)
                assert.strict.equal(st.recent.length, want, `statsKeep[${label(v)}]`)
                assert.strict.deepEqual(st.recent.map((r) => r.msg), Array.from({ length: 12 }, (_, i) => `m${i + 1}`).slice(12 - want), `statsKeep[${label(v)}]須留最近之${want}則`)
                assert.strict.equal(st.errorCount, 12, '計數與statsKeep無關')
                assert.strict.deepEqual(st.errorByEvent, { e: 12 })
            })
        }
    })

    it('R23(K3): opt.statsKeep非預期(負數、小數、非數字、NaN、±Infinity、布林、物件、陣列、BigInt、Symbol、函數、包裝物件、超出範圍)視為未給, 改用預設3且不拋錯; null、undefined亦取預設', async function() {
        // eslint-disable-next-line no-new-wrappers
        let bads = [-1, 1.5, 'abc', '', ' ', NaN, Infinity, -Infinity, true, false, {}, [], [2], 1001, 1e9, '1001', '-1', '0x10', '1,000', 10n, Symbol('s'), () => 2, new Number(2), new String('2'), null, undefined]
        for (let v of bads) {
            await use('keep-bad', { statsKeep: v }, (log) => {
                errs(log, 5)
                assert.strict.deepEqual(log.getStats().recent.map((r) => r.msg), ['m3', 'm4', 'm5'], `statsKeep[${label(v)}]應改用預設3`)
            })
        }
        //讀取拋錯(存取器)亦視為未給
        let opt = { fdLog: path.join(fdRoot, 'keep-getter'), interval: 'day', timeZone: 'UTC' }
        Object.defineProperty(opt, 'statsKeep', { get: () => boom('getter-throws'), enumerable: true })
        Object.defineProperty(opt, 'statsIgnoreEvents', { get: () => boom('getter-throws'), enumerable: true })
        let log = null
        assert.doesNotThrow(() => {
            log = mkRaw(opt)
        })
        errs(log, 5)
        assert.strict.deepEqual(log.getStats().recent.map((r) => r.msg), ['m3', 'm4', 'm5'])
        assert.strict.equal(log.getStats().errorCount, 5)
    })

    it('R23(K3、K9): opt.debug為true時, 非預期之statsKeep、statsIgnoreEvents各警告一次且不含傳入之值; 未給debug或非true、有效值、null則不警告; 未給funLog時改用console.warn', function() {
        getOptReader.resetWarned()
        let got = []
        let funLog = (msg, info) => got.push({ msg, info })
        mk('warn-on', { statsKeep: 'SECRET-VALUE-1', statsIgnoreEvents: ['ok', 'SECRET-VALUE-2', 5], debug: true, funLog })
        assert.strict.deepEqual(got.map((g) => g.msg), [
            '[w-syslog WSyslog] invalid opt.statsKeep: must be an integer from 0 to 1000, using default 3',
            '[w-syslog WSyslog] invalid opt.statsIgnoreEvents: must be an array of at most 100 non-empty strings, using default an empty array',
        ])
        assert.ok(got.every((g) => g.info.reason === 'invalid' && g.info.fn === 'w-syslog WSyslog'))
        assert.ok(!JSON.stringify(got).includes('SECRET-VALUE'), '警告不得含傳入之值')

        getOptReader.resetWarned()
        let got2 = []
        let funLog2 = (msg) => got2.push(msg)
        mk('warn-off1', { statsKeep: 'bad', funLog: funLog2 }) //未給debug
        mk('warn-off2', { statsKeep: 'bad', debug: 'true', funLog: funLog2 }) //debug非布林true
        mk('warn-off3', { statsKeep: 5, statsIgnoreEvents: ['x'], debug: true, funLog: funLog2 }) //有效值不警告
        mk('warn-off4', { statsKeep: null, statsIgnoreEvents: undefined, debug: true, funLog: funLog2 }) //null、undefined視為未給, 不警告
        assert.strict.deepEqual(got2, [])

        getOptReader.resetWarned()
        let warns = []
        let realWarn = console.warn
        console.warn = (...a) => warns.push(a.join(' '))
        try {
            mk('warn-console', { statsKeep: -5, debug: true }) //未給funLog
        }
        finally {
            console.warn = realWarn
        }
        assert.strict.deepEqual(warns, ['[w-syslog WSyslog] invalid opt.statsKeep: must be an integer from 0 to 1000, using default 3'])
        getOptReader.resetWarned()
    })

    it('R23(V4)、R24: opt須為一般物件且只讀自有屬性; 原型非Object.prototype或null之opt(自有或繼承之statsKeep、statsIgnoreEvents、debug)因WSyslog讀嚴格鍵而同步拋錯、不警告、不建立fdLog; 原型為null之opt為一般物件而照讀', function() {
        getOptReader.resetWarned()
        let got = []
        let funLog = (msg, info) => got.push({ msg, info })

        //opt之原型為另一物件(非一般物件): 鍵在原型上(繼承)或為自有皆然; WSyslog讀嚴格鍵fdLog(規則帳本R24)故拋錯(V4丙), 先於建立fdLog
        //一般物件之繼承之鍵(Object.prototype上之statsKeep、statsIgnoreEvents、debug、funLog)不讀, 見test/unit-opt.test.mjs之繼承案
        let o1 = Object.create({ statsKeep: 1, statsIgnoreEvents: ['e'], debug: true, funLog })
        Object.assign(o1, { fdLog: path.join(fdRoot, 'v4-inherit'), interval: 'day', timeZone: 'UTC' })
        let o2 = Object.create({})
        Object.assign(o2, { fdLog: path.join(fdRoot, 'v4-nonplain'), interval: 'day', timeZone: 'UTC', statsKeep: 1, statsIgnoreEvents: ['e'], debug: true, funLog })
        for (let o of [o1, o2]) {
            assert.throws(() => {
                mkRaw(o)
            }, (err) => err.message === 'invalid opt: must be a readable object')
            assert.ok(!fs.existsSync(o.fdLog), '拒收者不建立fdLog')
        }
        assert.strict.deepEqual(got, [], 'opt非一般物件時debug讀不到, 不警告')

        //原型為null之物件為一般物件: 自有之鍵照讀
        let o3 = Object.assign(Object.create(null), { fdLog: path.join(fdRoot, 'v4-nullproto'), interval: 'day', timeZone: 'UTC', statsKeep: 1, statsIgnoreEvents: ['x'] })
        let log3 = mkRaw(o3)
        errs(log3, 5)
        assert.strict.deepEqual(log3.getStats().recent.map((r) => r.msg), ['m5'], '原型為null之opt為一般物件, statsKeep照讀')
        getOptReader.resetWarned()
    })

    it('R23(V11、K9): 讀取拋錯之statsKeep、statsIgnoreEvents視為未給而取預設, opt.debug為true時各警告一次(reason為unreadable, 不含拋出之內容); 每鍵只取一次', function() {
        getOptReader.resetWarned()
        let got = []
        let funLog = (msg, info) => got.push({ msg, info })

        //讀取拋錯: debug為true時各警告一次, reason為unreadable, 訊息與資訊不含拋出之內容; 每鍵只取一次(存取器只被呼叫一次)
        let reads = { statsKeep: 0, statsIgnoreEvents: 0, debug: 0 }
        let o4 = { fdLog: path.join(fdRoot, 'v4-unreadable'), interval: 'day', timeZone: 'UTC', funLog }
        //rget, 計次之存取器: 每次讀取計入reads[k]後回傳fn()
        let rget = (k, fn) => {
            return {
                get: () => {
                    reads[k]++
                    return fn()
                },
                enumerable: true,
            }
        }
        Object.defineProperty(o4, 'statsKeep', rget('statsKeep', () => boom('SECRET-THROWN-1')))
        Object.defineProperty(o4, 'statsIgnoreEvents', rget('statsIgnoreEvents', () => boom('SECRET-THROWN-2')))
        Object.defineProperty(o4, 'debug', rget('debug', () => true))
        let log4 = null
        assert.doesNotThrow(() => {
            log4 = mkRaw(o4)
        })
        errs(log4, 5)
        assert.strict.deepEqual(log4.getStats().recent.map((r) => r.msg), ['m3', 'm4', 'm5'], '讀取拋錯取預設3')
        assert.strict.deepEqual(got.map((g) => g.msg), [
            '[w-syslog WSyslog] invalid opt.statsKeep: must be an integer from 0 to 1000, using default 3',
            '[w-syslog WSyslog] invalid opt.statsIgnoreEvents: must be an array of at most 100 non-empty strings, using default an empty array',
        ])
        assert.ok(got.every((g) => g.info.reason === 'unreadable' && g.info.fn === 'w-syslog WSyslog'), '讀取拋錯之reason為unreadable')
        assert.ok(!JSON.stringify(got).includes('SECRET-THROWN'), '警告不得含拋出之內容')
        assert.strict.deepEqual(reads, { statsKeep: 1, statsIgnoreEvents: 1, debug: 1 }, '每鍵只取一次')
        getOptReader.resetWarned()
    })

    it('R23: opt.statsIgnoreEvents所列event仍計入count與errorByEvent, 但不計入errorCount、不進入recent(可重試之逐項失敗不使本輪失敗, 亦不擠掉真正之錯誤)', function() {
        let { log } = mk('ignore', { statsIgnoreEvents: ['proc-retry', 'proc-skip'] })
        log.error({ event: 'proc-real', msg: 'real-1' })
        for (let i = 0; i < 10; i++) {
            log.error({ event: i % 2 === 0 ? 'proc-retry' : 'proc-skip', msg: `retry-${i}` })
        }
        log.fatal({ event: 'proc-retry', msg: 'fatal-retry' })
        let st = log.getStats()
        assert.strict.equal(st.count.error, 11)
        assert.strict.equal(st.count.fatal, 1)
        assert.strict.equal(st.errorCount, 1, '只有proc-real計入')
        assert.strict.deepEqual(st.errorByEvent, { 'proc-real': 1, 'proc-retry': 6, 'proc-skip': 5 })
        assert.strict.deepEqual(st.recent.map((r) => [r.event, r.msg]), [['proc-real', 'real-1']], 'recent不含所列event, 真正之錯誤不被擠掉')
    })

    it('R23: statsIgnoreEvents以event全字串比對: 子字串、大小寫不同、無event者不被略過; 超過100字元之event以全字串比對, 不因截斷後相同而混淆', function() {
        let long = 'e'.repeat(150)
        let { log } = mk('ignore-exact', { statsIgnoreEvents: ['proc-retry', long] })
        log.error({ event: 'proc-retry-x', msg: 'a' })
        log.error({ event: 'proc', msg: 'b' })
        log.error({ event: 'PROC-RETRY', msg: 'c' })
        log.error({ msg: 'd' })
        assert.strict.equal(log.getStats().errorCount, 4, '非全字串相同者皆計入')
        log.error({ event: long, msg: 'e' })
        assert.strict.equal(log.getStats().errorCount, 4, '全字串相同者略過')
        log.error({ event: `${long}z`, msg: 'f' }) //截斷後之鍵與long相同, 但全字串不同
        let st = log.getStats()
        assert.strict.equal(st.errorCount, 5, '截斷後相同但全字串不同者仍計入')
        assert.strict.equal(st.errorByEvent[`${'e'.repeat(100)}...`], 2, '依event計數以截斷後之鍵累計(含所列者)')
        assert.strict.deepEqual(st.recent.map((r) => r.msg), ['c', 'd', 'f'])
    })

    it('R23(K3): opt.statsIgnoreEvents非預期(非陣列、字串、含非字串或空字串或null或undefined之元素、巢狀陣列、稀疏陣列、超過100項、元素存取器拋錯)整個視為未給, 全部計入errorCount', async function() {
        let tooMany = Array.from({ length: 101 }, (_, i) => (i === 0 ? 'ev' : `ev-${i}`)) //101項, 第1項即被記錄之event(若被接受則會被略過)
        // eslint-disable-next-line no-sparse-arrays
        let sparse = ['ev', , 'x']
        let thrower = ['ev']
        Object.defineProperty(thrower, 0, { get: () => boom('element-throws'), enumerable: true })
        let bads = ['ev', {}, 5, true, ['ev', 5], ['ev', ''], ['ev', null], ['ev', undefined], [['ev']], sparse, thrower, tooMany, { length: 1, 0: 'ev' }]
        for (let v of bads) {
            await use('ignore-bad', { statsIgnoreEvents: v }, (log) => {
                log.error({ event: 'ev', msg: 'x' })
                assert.strict.equal(log.getStats().errorCount, 1, `statsIgnoreEvents[${label(v)}]應視為未給`)
            })
        }
        for (let v of [null, undefined]) {
            await use('ignore-nil', { statsIgnoreEvents: v }, (log) => {
                log.error({ event: 'ev', msg: 'x' })
                assert.strict.equal(log.getStats().errorCount, 1)
            })
        }
        //空陣列與恰100項為有效
        await use('ignore-empty', { statsIgnoreEvents: [] }, (log) => {
            log.error({ event: 'ev', msg: 'x' })
            assert.strict.equal(log.getStats().errorCount, 1)
        })
        await use('ignore-100', { statsIgnoreEvents: tooMany.slice(0, 100) }, (log) => {
            log.error({ event: 'ev', msg: 'x' }) //第1項
            log.error({ event: 'ev-99', msg: 'x' }) //第100項
            assert.strict.equal(log.getStats().errorCount, 0, '恰100項為有效')
            log.error({ event: 'ev-100', msg: 'x' }) //第101項不在其內
            assert.strict.equal(log.getStats().errorCount, 1)
        })
    })

    it('R23(K4、V9、V11): statsIgnoreEvents以檢測時之副本使用(不因之後元素變動而改變), 元素為存取器者不呼叫之而整個視為未給, 不改寫呼叫端之opt', async function() {
        let reads = 0
        let arr = ['a']
        Object.defineProperty(arr, 0, {
            get() {
                reads++
                return 'ev-x'
            },
            enumerable: true,
            configurable: true,
        })
        await use('ignore-accessor', { statsKeep: '2', statsIgnoreEvents: arr }, (log) => {
            log.error({ event: 'ev-x', msg: 'a' })
            log.error({ event: 'ev-x', msg: 'b' })
            assert.strict.equal(reads, 0, '元素之存取器不得被呼叫')
            assert.strict.equal(log.getStats().errorCount, 2, '含存取器元素者整個視為未給(寧多計失敗, 不漏計)')
        })

        let list = ['ev-a']
        await use('ignore-copy', { statsIgnoreEvents: list }, (log) => {
            list.push('ev-b') //建立後呼叫端變動陣列, 不影響已建立之logger
            list[0] = 'ev-z'
            log.error({ event: 'ev-a', msg: 'a' })
            log.error({ event: 'ev-b', msg: 'b' })
            log.error({ event: 'ev-z', msg: 'z' })
            let st = log.getStats()
            assert.strict.equal(st.errorCount, 2, '只有建立時之ev-a被略過')
            assert.strict.deepEqual(st.recent.map((r) => r.event), ['ev-b', 'ev-z'])
        })

        //V9: 不改寫呼叫端之opt(WSyslog收到之即此原物件)
        let funLog = () => {}
        let o3 = { fdLog: path.join(fdRoot, 'v9'), interval: 'day', timeZone: 'UTC', statsKeep: '2', statsIgnoreEvents: ['a', 'b'], debug: true, funLog }
        let arr3 = o3.statsIgnoreEvents
        let before = JSON.stringify(o3)
        let log3 = mkRaw(o3)
        log3.error({ event: 'a', msg: 'x' })
        log3.getStats()
        assert.strict.equal(JSON.stringify(o3), before, '不改寫呼叫端之opt')
        assert.ok(o3.statsIgnoreEvents === arr3 && o3.funLog === funLog)
    })

    //forms, 各呼叫形式之預期[args, event, msg]: msg為pino實際寫出之msg轉為字串(字串原樣, 數字/布林/bigint轉字串, 其餘為''), 以下案同時與log檔之實際內容比對
    let forms = [
        [[{ event: 'f1', msg: 'm1', extra: 1 }], 'f1', 'm1'],
        [['plain'], '', 'plain'],
        [[new Error('boom')], '', 'boom'],
        [[{ event: 'f2' }, 'second'], 'f2', 'second'],
        [[{ event: 'f3', msg: 'm3' }, 'second3'], 'f3', 'second3'], //第2引數優先
        [[{ event: 'f4', err: new Error('E4') }], 'f4', 'E4'], //無msg取err.message
        [[{ event: 'f5', msg: 12 }], 'f5', '12'],
        [[{ event: 'f6', msg: { a: 1 } }], 'f6', ''],
        [[{ event: 7, msg: 'm7' }], '', 'm7'],
        [[{ event: 'f8', msg: '' }], 'f8', ''],
        [[{ event: 'f8b', msg: '', err: new Error('E8b') }], 'f8b', ''], //msg為''不是undefined, 不取err.message
        [[{ event: 'f8c', msg: null, err: new Error('E8c') }], 'f8c', ''],
        [[{ event: 'f8d', msg: undefined, err: new Error('E8d') }], 'f8d', 'E8d'],
        [[{ event: 'f9', err: 'just-string' }], 'f9', ''],
        [[{ event: 'f10', err: new Error('') }], 'f10', ''],
        [[new Error('E9'), 'ctx'], '', 'ctx'],
        [[new Error('E9b'), 7], '', '7'],
        [[{ event: 'f11', msg: 'keep' }, undefined], 'f11', 'keep'],
        [[{ event: 'f12', msg: 'keep' }, null], 'f12', ''], //第2引數非undefined即覆寫
        [[{ event: 'f13', msg: 'keep' }, { a: 1 }], 'f13', ''],
        [[{ event: 'f14', msg: 'keep' }, ''], 'f14', ''],
        [[{ event: 'f15' }, 42], 'f15', '42'],
        [[42], '', '42'],
        [[true], '', 'true'],
        [[10n], '', '10'],
        [[null, 'ns'], '', 'ns'],
        [[undefined, 'us'], '', 'us'],
        [[null], '', ''],
        [[], '', ''],
        [[[1, 2]], '', ''],
        [[{ event: 'f16' }, new Error('E16')], 'f16', 'E16'], //第2引數為Error: 寫出與統計皆為其message(帳本K14)
        [[{ event: 'f17', msg: new Error('E17') }], 'f17', 'E17'], //msg值為Error
        [[Object.assign(new Error(''), { message: 18 })], '', '18'], //第1引數為Error而message非字串: pino以message原值寫出(數字), 統計同之
        [[{ event: 'f19', err: { message: 19 } }], 'f19', '19'], //無msg取err.message, 其值非字串者同上
        [[{ event: 'f20', msg: 'keep' }, () => 1], 'f20', ''], //第2引數為函數: 寫出'', 不留obj.msg(帳本R23規則三之4)
        [[{ event: 'f21', msg: () => 1, err: new Error('E21') }], 'f21', ''], //msg值為函數, 非undefined故不取err.message
    ]

    it('R23: event與msg之取法對應pino之呼叫形式, 且與log檔實際寫出之msg逐案一致(物件、字串、數字、Error、物件加第2引數、值為Error、值為函數等36種形式)', async function() {
        let { log, fdLog } = mk('forms', { statsKeep: 100 })
        for (let [args] of forms) {
            log.error(...args)
        }
        let rs = log.getStats().recent
        assert.strict.equal(rs.length, forms.length, '每種形式各一則')
        await log.clear()
        let rows = kit.readLog(fdLog).rows
        assert.strict.equal(rows.length, forms.length, 'log檔每種形式各一列')
        let text = (v) => (typeof v === 'string' ? v : ((typeof v === 'number' || typeof v === 'boolean') ? String(v) : ''))
        for (let i = 0; i < forms.length; i++) {
            let [args, event, msg] = forms[i]
            let nm = `形式#${i}(${args.map(label).join(', ')})`
            assert.strict.deepEqual([rs[i].event, rs[i].msg], [event, msg], `${nm}: recent之event、msg`)
            assert.strict.equal(rs[i].msg, text(rows[i].msg), `${nm}: recent.msg須同log檔實際寫出之msg`)
            assert.strict.equal(rs[i].event, typeof rows[i].event === 'string' ? rows[i].event : '', `${nm}: recent.event須同log檔實際寫出之event`)
        }
    })

    //written, 物件與非有限數值之預期[名稱, 產生值(計次函數cnt包住其toJSON), log檔寫出之值(undefined為無法以JSON表示者: event不寫出該鍵, msg寫出'')]; 寫出之值依JSON.stringify之規則, 不取自被測物
    let TEXT_UNSER = '[unable to serialize, circular reference is too complex to analyze]' //pino對無法序列化者所寫
    let loop = () => {
        let o = { [Symbol.toStringTag]: 'String' }
        o.self = o
        return o
    }
    let self = (cnt) => {
        let o = { c: 3 }
        o.toJSON = cnt(() => o)
        return o
    }
    /* eslint-disable no-new-wrappers */
    let written = [
        ['Date', () => new Date(0), '1970-01-01T00:00:00.000Z'],
        ['無效Date', () => new Date(NaN), null],
        ['URL', () => new URL('http://example.com/a'), 'http://example.com/a'],
        ['new String', () => new String('bx'), 'bx'],
        ['new Number', () => new Number(5), 5],
        ['new Number(NaN)', () => new Number(NaN), null],
        ['new Boolean(false)', () => new Boolean(false), false],
        ['NaN', () => NaN, null],
        ['-Infinity', () => -Infinity, null],
        ['偽造標籤之物件', () => ({ [Symbol.toStringTag]: 'String', a: 1 }), { a: 1 }],
        ['偽造標籤而循環參照之物件', loop, { self: '[Circular]' }],
        ['無法判定原型之Proxy', () => new Proxy({ message: 'pm', a: 1 }, { getPrototypeOf: () => boom('proto') }), { message: 'pm', a: 1 }], //判定是否為Error時拋錯者, 當成一般物件
        ['陣列', () => [1], [1]],
        ['toJSON回字串', (cnt) => ({ toJSON: cnt(() => 'tj') }), 'tj'],
        ['toJSON回數字', (cnt) => ({ toJSON: cnt(() => 7) }), 7],
        ['toJSON回bigint', (cnt) => ({ toJSON: cnt(() => 9n) }), 9],
        ['toJSON回NaN', (cnt) => ({ toJSON: cnt(() => NaN) }), null],
        ['toJSON回物件', (cnt) => ({ toJSON: cnt(() => ({ b: 2 })) }), { b: 2 }],
        ['toJSON回自身', self, { c: 3 }],
        ['toJSON依所收之鍵', (cnt) => ({ toJSON: cnt((k) => `arg ${JSON.stringify(k)}`) }), 'arg ""'], //pino以值本身為最外層序列化, 鍵為''
        ['toJSON回Date', (cnt) => ({ toJSON: cnt(() => new Date(0)) }), {}], //JSON.stringify不再呼叫回傳值之toJSON
        ['toJSON回包裝字串', (cnt) => ({ toJSON: cnt(() => new String('nb')) }), 'nb'],
        ['toJSON回Error', (cnt) => ({ toJSON: cnt(() => new Error('inner')) }), {}], //回傳之Error寫出為物件, 不取其message
        ['Symbol', () => Symbol('s'), undefined],
        ['函數', () => () => 1, undefined],
        ['toJSON回undefined', (cnt) => ({ toJSON: cnt(() => undefined) }), undefined],
        ['toJSON回Symbol', (cnt) => ({ toJSON: cnt(() => Symbol('s')) }), undefined],
        ['toJSON拋錯', (cnt) => ({ toJSON: cnt(() => boom('tj')) }), TEXT_UNSER],
        //包裝物件依內容而非標籤判定: 自訂標籤者、他realm者仍為包裝物件; 其寫出之值依自身之toString(字串)、valueOf(數字), 布林不經valueOf
        ['自訂標籤之new String', () => Object.assign(new String('bt'), { [Symbol.toStringTag]: 'X' }), 'bt'],
        ['他realm之new String', () => vm.runInNewContext('new String("vs")'), 'vs'],
        ['他realm之new Number', () => vm.runInNewContext('new Number(8)'), 8],
        ['他realm之new Boolean', () => vm.runInNewContext('new Boolean(true)'), true],
        ['自訂toString之new String', () => Object.assign(new String('bx'), { toString: () => 'ts' }), 'ts'],
        ['自訂valueOf之new String', () => Object.assign(new String('bx'), { valueOf: () => 'vo' }), 'bx'],
        ['自訂valueOf之new Number', () => Object.assign(new Number(5), { valueOf: () => 6 }), 6],
        ['自訂valueOf之new Boolean', () => Object.assign(new Boolean(false), { valueOf: () => true }), false],
    ]
    //retry, 序列化失敗者: pino寫出err時再試一次, 故其toJSON於寫出err時被呼叫2次
    let retry = ['toJSON回bigint', 'toJSON拋錯']
    /* eslint-enable no-new-wrappers */

    it('R23規則三: msg與event為Date、包裝物件、帶toJSON之物件、NaN等時, 統計取用之文字與log檔寫出者相同, event與msg之toJSON每筆只呼叫一次, 取自err.message者於寫出err時另被呼叫, 監聽者所見亦同', async function() {
        assert.ok(written.filter(([name]) => name.startsWith('他realm')).every(([, gen]) => !(gen() instanceof Object)), '前提: 確為他realm之物件')
        let { log, fdLog } = mk('written', { statsKeep: 1000 })
        let heard = []
        log.on('error', () => heard.push(log.getStats().recent.at(-1).msg))
        let places = {
            'obj.msg': (v) => [{ event: 'w', msg: v }],
            '第2引數': (v) => [{ event: 'w' }, v],
            '(null, v)': (v) => [null, v],
            'err.message': (v) => [{ event: 'w', err: { message: v } }],
            'obj.event': (v) => [{ event: v, msg: 'mm' }],
        }
        let cases = []
        for (let [name, gen, inFile] of written) {
            for (let [place, toArgs] of Object.entries(places)) {
                let c = { name: `${name} ${place}`, place, nCall: (place !== 'err.message') ? 1 : (retry.includes(name) ? 3 : 2), inFile: (inFile === undefined && place !== 'obj.event') ? '' : inFile, n: 0, bTj: false }
                let cnt = (fn) => {
                    c.bTj = true
                    return function(k) {
                        c.n++
                        return fn.call(this, k)
                    }
                }
                log.error(...toArgs(gen(cnt)))
                cases.push(c)
            }
        }
        let rs = log.getStats().recent
        assert.strict.equal(rs.length, cases.length)
        await log.clear()
        let { rows, bad } = kit.readLog(fdLog)
        assert.strict.equal(bad, 0)
        assert.strict.equal(rows.length, cases.length)
        let text = (v) => (typeof v === 'string' ? v : ((typeof v === 'number' || typeof v === 'boolean') ? String(v) : ''))
        cases.forEach((c, i) => {
            let bEvent = c.place === 'obj.event'
            assert.strict.deepEqual(bEvent ? rows[i].event : rows[i].msg, c.inFile, `${c.name}: log檔寫出之值`)
            assert.strict.equal(rs[i].msg, bEvent ? 'mm' : text(c.inFile), `${c.name}: 統計之msg`)
            assert.strict.equal(rs[i].event, bEvent ? (typeof c.inFile === 'string' ? c.inFile : '') : (c.place === '(null, v)' ? '' : 'w'), `${c.name}: 統計之event`)
            assert.strict.equal(heard[i], rs[i].msg, `${c.name}: 監聽者內讀得之統計`)
            if (c.bTj) {
                assert.strict.equal(c.n, c.nCall, `${c.name}: toJSON之呼叫次數`)
            }
        })
    })

    it('R23規則三: 自訂Symbol.toStringTag為String之一般物件不當成包裝物件, 其巢狀內容之toJSON每筆只於寫出時呼叫一次', async function() {
        let { log, fdLog } = mk('written-tag', { statsKeep: 10 })
        let n = 0
        let mkTag = () => ({ [Symbol.toStringTag]: 'String', child: { toJSON: () => `c${++n}` } })
        log.error({ event: 'tag', msg: mkTag() })
        log.error({ event: mkTag(), msg: 'x' })
        log.error({ event: 'tag', msg: { toJSON: mkTag } })
        assert.strict.equal(n, 3)
        assert.strict.deepEqual(log.getStats().recent.map((r) => [r.event, r.msg]), [['tag', ''], ['', 'x'], ['tag', '']])
        await log.clear()
        assert.strict.deepEqual(kit.readLog(fdLog).rows.map((r) => [r.event, r.msg]), [['tag', { child: 'c1' }], [{ child: 'c2' }, 'x'], ['tag', { child: 'c3' }]])
    })

    it('R23規則三之4: 各等級之msg無法以JSON表示(函數、Symbol, 或toJSON回傳undefined、函數、Symbol)者寫出\'\', 該筆日誌不遺失', async function() {
        let { log, fdLog } = mk('written-vanish', { statsKeep: 10 })
        let gens = [() => Symbol('s'), () => () => 1, () => Object.assign(() => 1, { toJSON: () => 'f' }), () => ({ toJSON: () => undefined }), () => ({ toJSON: () => () => 1 }), () => ({ toJSON: () => Symbol('s') })]
        let n = 0
        for (let level of ['fatal', 'error', 'warn', 'info']) {
            for (let gen of gens) {
                log[level]({ n: n++ }, gen())
                log[level]({ n: n++, msg: gen() })
            }
        }
        log.info({ n: 'date' }, new Date(0))
        log.info({ n: 'key' }, { toJSON: (k) => `arg ${JSON.stringify(k)}` }) //toJSON仍收到pino序列化時之鍵
        await log.clear()
        let { rows, bad } = kit.readLog(fdLog)
        assert.strict.equal(bad, 0)
        assert.strict.deepEqual(rows.map((r) => [r.n, r.msg]), [...Array.from({ length: n }, (_, i) => [i, '']), ['date', '1970-01-01T00:00:00.000Z'], ['key', 'arg ""']])
    })

    it('R23規則三: 同一物件兼為event與msg者其toJSON只呼叫一次; 值為Error者msg取message而不經其toJSON, event依其toJSON; 寫出為字串之event依statsIgnoreEvents比對', async function() {
        let { log, fdLog } = mk('written-share', { statsKeep: 10, statsIgnoreEvents: ['ig'] })
        let n = 0
        let v = { toJSON: () => `v${++n}` }
        log.error({ event: v, msg: v })
        assert.strict.equal(n, 1)
        let mkErr = () => Object.assign(new Error('E-msg'), { toJSON: () => 'E-json' })
        log.error({ event: mkErr(), msg: mkErr() })
        // eslint-disable-next-line no-new-wrappers
        log.error({ event: new String('ig'), msg: 'x' })
        let st = log.getStats()
        assert.strict.deepEqual(st.recent.map((r) => [r.event, r.msg]), [['v1', 'v1'], ['E-json', 'E-msg']])
        assert.strict.equal(st.errorCount, 2)
        assert.strict.deepEqual(st.errorByEvent, { 'v1': 1, 'E-json': 1, 'ig': 1 })
        await log.clear()
        assert.strict.deepEqual(kit.readLog(fdLog).rows.map((r) => [r.event, r.msg]), [['v1', 'v1'], ['E-json', 'E-msg'], ['ig', 'x']])
    })

    it('R23規則三: 同一個Error實例兼為event與msg(msg欄位、第2引數; 有無toJSON、toJSON拋錯)時, msg取其message而event依其寫出之值, log檔與統計逐欄相同', async function() {
        let { log, fdLog } = mk('written-share-err', { statsKeep: 100 })
        let kinds = [
            [() => new Error('E-plain'), {}, 'E-plain'],
            [() => Object.assign(new Error('E-msg'), { toJSON: () => 'E-json' }), 'E-json', 'E-msg'],
            [() => Object.assign(new Error('E-boom'), { toJSON: () => boom('tj') }), TEXT_UNSER, 'E-boom'],
        ]
        let places = [(e) => [{ event: e, msg: e }], (e) => [{ event: e }, e], (e) => [{ event: e, msg: 'keep' }, e]]
        let expects = []
        for (let level of ['fatal', 'error', 'info']) {
            for (let [gen, event, msg] of kinds) {
                for (let toArgs of places) {
                    log[level](...toArgs(gen()))
                    expects.push([level, event, msg])
                }
            }
        }
        let rs = log.getStats().recent
        await log.clear()
        let { rows, bad } = kit.readLog(fdLog)
        assert.strict.equal(bad, 0)
        assert.strict.deepEqual(rows.map((r) => [r.event, r.msg]), expects.map(([, event, msg]) => [event, msg]))
        assert.strict.deepEqual(rs.map((r) => [r.level, r.event, r.msg]), expects.filter(([level]) => level !== 'info').map(([level, event, msg]) => [level, typeof event === 'string' ? event : '', msg]))
    })

    it('R23規則三: 第2引數為物件而其後另有引數者由pino併為一個字串, 統計之msg為\'\'且不另呼叫其toJSON; fatal與error以外之等級由pino照常取值', async function() {
        let { log, fdLog } = mk('written-args', { statsKeep: 10 })
        let n = 0
        let v = { toJSON: () => `v${++n}` }
        log.error({ event: 'a' }, v, 'tail')
        assert.strict.equal(n, 1)
        log.error({ event: 'a' }, null, 'tail')
        log.error({ event: 'a' }, 'text', 'tail') //第2引數為字串者照取
        log.info({ event: 'b', msg: v })
        assert.strict.equal(n, 2)
        log.error({ event: 'a' }, new Error('E-tail'), 'tail') //第2引數為Error者統計照取其message
        assert.strict.deepEqual(log.getStats().recent.map((r) => r.msg), ['', '', 'text', 'E-tail'])
        await log.clear()
        let msgs = kit.readLog(fdLog).rows.map((r) => r.msg)
        assert.ok(typeof msgs[0] === 'string' && msgs[0].startsWith('"v1"'), `併為一個字串: ${JSON.stringify(msgs[0])}`) //其後引數之併法屬pino, 不釘住
        assert.strict.deepEqual(msgs.slice(1, 4), [null, 'text', 'v2'])
    })

    it('R23規則三: 寫入期間使用端之碼再呼叫log方法, 或pino寫入時拋錯者, 不影響本筆與其後各筆所寫出之值', async function() {
        let { log, fdLog } = mk('written-nest', { statsKeep: 10 })
        let gen = (tag) => {
            let n = 0
            return { toJSON: () => `${tag}${++n}` }
        }
        //鍵a先於msg序列化, 其toJSON內再記一筆; 外層msg須仍為已取得之值
        let outer = gen('out')
        let relog = () => {
            log.error({ event: 'in', msg: gen('in') })
            return 1
        }
        log.error({ a: { toJSON: relog }, event: 'out', msg: outer })
        //pino拋錯(第1引數為已撤銷之Proxy)後, 同一物件於其後之紀錄須重新取值
        let r = Proxy.revocable({}, {})
        r.revoke()
        let again = gen('again')
        assert.throws(() => log.error(r.proxy, again))
        log.info({ event: 'next', msg: again })
        await log.clear()
        assert.strict.deepEqual(kit.readLog(fdLog).rows.map((x) => [x.event, x.msg]), [['in', 'in1'], ['out', 'out1'], ['next', 'again2']])
    })

    it('R23規則三: 值為Error物件之第2引數或msg, log檔寫出之msg與統計之msg一致皆為其message字串(message非字串或讀取拋錯為\'\'), 不寫出{}(帳本K14)', async function() {
        //pino對Error值之msg原寫出{}(JSON.stringify(Error)), 內容遺失; 由msg序列化器改為message字串(同toText之Error分支: 字串message原樣、非字串message為'')
        let { log, fdLog } = mk('err-valued', { statsKeep: 20 })
        let eNum = new Error('E-num')
        Object.defineProperty(eNum, 'message', { value: 5 }) //message非字串
        let eGet = new Error('E-get')
        Object.defineProperty(eGet, 'message', {
            get() {
                return boom('message-getter') //讀取message拋錯
            },
        })
        let eEmpty = new Error('')
        class MyErr extends Error {}
        let cases = [
            [[{ event: 'g1' }, new Error('E-g1')], 'g1', 'E-g1'], //第2引數為Error
            [[{ event: 'g2', msg: new Error('E-g2') }], 'g2', 'E-g2'], //msg值為Error
            [[{ event: 'g3' }, eNum], 'g3', ''],
            [[{ event: 'g4', msg: eNum }], 'g4', ''],
            [[{ event: 'g5' }, eEmpty], 'g5', ''],
            [[null, new Error('E-g6')], '', 'E-g6'],
            [[undefined, new Error('E-g7')], '', 'E-g7'],
            [[new Error('E-g8a'), new Error('E-g8b')], '', 'E-g8b'], //第1個Error由pino寫入err鍵, 第2個為msg
            [[{ event: 'g9' }, new MyErr('E-g9')], 'g9', 'E-g9'], //Error子類別
            [[{ event: 'g10' }, eGet], 'g10', ''], //message存取器拋錯: 不拋錯, 視為''
            [[{ event: 'g11', msg: eGet }], 'g11', ''],
        ]
        for (let [args] of cases) {
            assert.doesNotThrow(() => log.error(...args))
        }
        let rs = log.getStats().recent
        assert.strict.equal(rs.length, cases.length, '統計每則一筆')
        await log.clear()
        let rows = kit.readLog(fdLog).rows
        assert.strict.equal(rows.length, cases.length, 'log檔每則一列')
        for (let i = 0; i < cases.length; i++) {
            let [args, event, msg] = cases[i]
            let nm = `案#${i}(${event || args.map(label).join(', ')})`
            assert.strict.equal(typeof rows[i].msg, 'string', `${nm}: log檔寫出之msg須為字串(不為{})`)
            assert.strict.equal(rows[i].msg, msg, `${nm}: log檔寫出之msg`)
            assert.strict.equal(rs[i].msg, rows[i].msg, `${nm}: 統計之msg須同log檔寫出之msg`)
            assert.strict.equal(rs[i].event, event, `${nm}: 統計之event`)
            assert.strict.equal(rows[i].event === undefined ? '' : rows[i].event, event, `${nm}: log檔之event照常`)
        }
        assert.strict.equal(rows[7].err.message, 'E-g8a', '第1個Error仍由pino之err序列化器寫入err鍵')
    })

    it('R23: 不還原pino之printf式插值(%s), 讀取拋錯(存取器)之欄位只使該欄位為空字串而不拋錯、不影響計數與寫檔', async function() {
        let { log, fdLog } = mk('fmt-getter', { statsKeep: 10 })
        log.error('fmt %s', 'x')
        log.error({ event: 'fe' }, 'fmt2 %s', 'y')
        let n = 0
        let obj = {
            get event() {
                n++
                if (n === 1) {
                    throw new Error('first-read')
                }
                return 'ev-getter'
            },
            msg: 'm-getter',
        }
        assert.doesNotThrow(() => log.error(obj)) //統計之讀取先於emit與pino, 第1次讀取之拋錯被隔離
        let k = 0
        let objMsg = { event: 'ev-m' }
        Object.defineProperty(objMsg, 'msg', {
            get() {
                k++
                if (k === 1) {
                    throw new Error('msg-first-read')
                }
                return 'msg-second'
            },
            enumerable: true,
        })
        assert.doesNotThrow(() => log.error(objMsg)) //msg之第1次讀取(統計)拋錯被隔離
        let st = log.getStats()
        assert.strict.deepEqual(st.recent.map((r) => [r.event, r.msg]), [['', 'fmt %s'], ['fe', 'fmt2 %s'], ['', 'm-getter'], ['ev-m', '']])
        assert.strict.equal(st.count.error, 4)
        assert.strict.equal(st.errorCount, 4)
        await log.clear()
        let rows = kit.readLog(fdLog).rows
        assert.strict.equal(rows.find((r) => r.event === 'ev-getter').msg, 'm-getter', 'pino照常寫出')
        assert.strict.equal(rows.find((r) => r.event === 'ev-m').msg, 'msg-second', 'pino照常寫出')
        assert.strict.equal(rows[0].msg, 'fmt x', '寫出之msg已插值而統計不還原(文件載明之限制)')
    })

    it('R23: 第1引數為非文字(Symbol、函數)時仍計入該次呼叫, recent之event、msg為空字串, 不拋錯', function() {
        let { log } = mk('nontext', { statsKeep: 5 })
        assert.doesNotThrow(() => log.error(Symbol('s'))) //pino不寫出任何列
        assert.doesNotThrow(() => log.error(function foo() {}))
        let st = log.getStats()
        assert.strict.equal(st.count.error, 2)
        assert.strict.equal(st.errorCount, 2)
        assert.strict.deepEqual(st.recent.map((r) => [r.event, r.msg]), [['', ''], ['', '']])
    })

    it('R23: 引數為已撤銷之Proxy(pino本身即會拋)時, 統計仍計入該次呼叫且recent之event、msg為空字串, 統計本身不拋錯', function() {
        let { log } = mk('revoked')
        let r = Proxy.revocable({}, {})
        r.revoke()
        let thrown = null
        try {
            log.error(r.proxy)
        }
        catch (err) {
            thrown = err
        }
        assert.ok(thrown !== null, '由pino拋出(本案前提: 已撤銷之Proxy不可讀)')
        let st = log.getStats()
        assert.strict.equal(st.count.error, 1)
        assert.strict.equal(st.errorCount, 1)
        assert.strict.deepEqual(st.errorByEvent, { '': 1 })
        assert.strict.deepEqual(st.recent.map((x) => [x.event, x.msg]), [['', '']])
    })

    it('R23(D3、D4): msg與event先遮憑證(wsemi maskDiagText)再截斷至200與100字元, 不留殘缺之憑證或孤立之代理碼元; 遮罩只用於getStats輸出, log檔內容不變', async function() {
        let { log, fdLog } = mk('mask', { statsKeep: 20 })
        log.error({ event: 'db', msg: 'connect postgres://u1:pw1234secret@db:5432/a failed, password=abc999 token: tk-777 Authorization: Bearer bb-555' })
        log.error({ event: 'long', msg: 'x'.repeat(500) })
        log.error({ event: 'cut-cred', msg: `${'a'.repeat(185)} postgres://u1:pw1234secret@db/x` }) //憑證落在截斷點附近
        log.error({ event: 'e'.repeat(300), msg: 'long-event' })
        log.error({ event: 'sur', msg: `a${'😀'.repeat(150)}` }) //msg之截斷點落在代理對中間
        log.error({ event: `${'e'.repeat(99)}😀x`, msg: 'sur-event' }) //event之截斷點落在代理對中間
        log.error({ event: 'fetch postgres://u2:pw5678secret@h2/db', msg: 'ev-cred' }) //event亦可能含憑證
        log.error({ event: 'big', msg: `${'z'.repeat(1024 * 1024)} postgres://u3:pw9999@h3/d` }) //超大msg(1MB, 低於thread-stream於worker READY前大量寫入之風險門檻), 長度有界
        let st = log.getStats()
        let rs = st.recent
        let by = Object.fromEntries(rs.map((r) => [r.msg === 'long-event' ? 'long-event' : r.event.slice(0, 5), r]))
        let all = JSON.stringify(st)
        for (let s of ['pw1234', 'abc999', 'tk-777', 'bb-555', 'pw5678', 'pw9999', 'u1:', 'u2:']) {
            assert.ok(!all.includes(s), `憑證片段[${s}]不得出現在getStats輸出: ${all.slice(0, 300)}`)
        }
        assert.ok(by['db'].msg.includes('postgres://***@db:5432/a failed'), `遮罩後之msg: ${by['db'].msg}`)
        assert.strict.equal(by['long'].msg, `${'x'.repeat(200)}...`)
        assert.strict.equal(by['cut-c'].msg.slice(0, 185), 'a'.repeat(185))
        assert.ok(by['cut-c'].msg.endsWith('...') && by['cut-c'].msg.length === 203, `遮罩後再截斷: ${by['cut-c'].msg}`)
        assert.strict.equal(by['long-event'].event, `${'e'.repeat(100)}...`)
        assert.ok(!lone(by['sur'].msg) && by['sur'].msg.endsWith('...') && by['sur'].msg.length <= 203, 'msg不得有孤立之代理碼元')
        let evSur = rs.find((r) => r.msg === 'sur-event').event
        assert.strict.equal(evSur, `${'e'.repeat(99)}...`, 'event截斷點落在代理對中間時多捨一個碼元')
        assert.ok(!lone(evSur))
        assert.strict.equal(rs.find((r) => r.msg === 'ev-cred').event, 'fetch postgres://***@h2/db', 'event先遮憑證')
        let big = rs.find((r) => r.event === 'big').msg
        assert.ok(big.length <= 203, `超大msg須截至200字元: ${big.length}`)
        assert.ok(Object.keys(st.errorByEvent).includes('fetch postgres://***@h2/db') && !Object.keys(st.errorByEvent).some((k) => k.includes('pw5678')), 'errorByEvent之鍵亦經遮罩')
        assert.ok(Object.keys(st.errorByEvent).every((k) => k.length <= 103))
        await log.clear()
        //log檔內容不遮罩(維持既有行為)
        let rows = kit.readLog(fdLog).rows
        assert.ok(rows.some((r) => r.event === 'db' && r.msg.includes('pw1234secret') && r.msg.includes('abc999')), 'log檔仍為原msg')
        assert.ok(rows.some((r) => r.event === 'fetch postgres://u2:pw5678secret@h2/db'), 'log檔仍為原event')
    })

    it('R23(D4): 截斷之邊界: 恰200字元之msg與恰100字元之event原樣保留, 多1字元即截斷並接"..."', function() {
        let { log } = mk('cut-edge', { statsKeep: 10 })
        log.error({ event: 'b'.repeat(100), msg: 'm'.repeat(200) })
        log.error({ event: 'c'.repeat(101), msg: 'n'.repeat(201) })
        log.error({ event: 'd'.repeat(99), msg: 'o'.repeat(199) })
        let rs = log.getStats().recent
        assert.strict.deepEqual(rs.map((r) => [r.event.length, r.msg.length]), [[100, 200], [103, 203], [99, 199]])
        assert.strict.equal(rs[0].event, 'b'.repeat(100))
        assert.strict.equal(rs[0].msg, 'm'.repeat(200))
        assert.strict.equal(rs[1].event, `${'c'.repeat(100)}...`)
        assert.strict.equal(rs[1].msg, `${'n'.repeat(200)}...`)
    })

    it('R23(D3): statsIgnoreEvents以原event全字串比對(含憑證之event亦可被略過), errorByEvent之鍵為遮罩後之event', function() {
        let raw = 'sync postgres://u4:pw4444secret@h4/db'
        let { log } = mk('ignore-cred', { statsIgnoreEvents: [raw] })
        log.error({ event: raw, msg: 'x' })
        log.error({ event: 'sync postgres://***@h4/db', msg: 'y' }) //與遮罩後之字串相同但原字串不同, 不被略過
        let st = log.getStats()
        assert.strict.equal(st.errorCount, 1)
        assert.strict.deepEqual(st.errorByEvent, { 'sync postgres://***@h4/db': 2 })
        assert.strict.deepEqual(st.recent.map((r) => r.msg), ['y'])
        assert.ok(!JSON.stringify(st).includes('pw4444'))
    })

    it('R23(D4): 統計有界: errorByEvent之不同event至多100個, 超出者併入"(other)"(已出現者續計); recent至多statsKeep則; event為__proto__、constructor等亦為自有鍵', function() {
        let { log } = mk('cap')
        log.error({ event: 'ev-0', msg: 'x' })
        for (let i = 0; i < 149; i++) {
            log.error({ event: `ev-${i + 1}`, msg: 'x' })
        }
        log.error({ event: 'ev-0', msg: 'x' })
        let st = log.getStats()
        let keys = Object.keys(st.errorByEvent)
        assert.strict.equal(keys.length, 101, '100個event加"(other)"')
        assert.strict.equal(st.errorByEvent['(other)'], 50)
        assert.strict.equal(st.errorByEvent['ev-0'], 2, '上限前已出現者續計')
        assert.strict.equal(Object.values(st.errorByEvent).reduce((a, b) => a + b, 0), 151, '總數不漏')
        assert.strict.equal(st.errorCount, 151)
        assert.strict.equal(st.recent.length, 3)

        let { log: log2 } = mk('proto')
        for (let ev of ['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf']) {
            log2.error({ event: ev, msg: 'x' })
            log2.error({ event: ev, msg: 'y' })
        }
        let e2 = log2.getStats().errorByEvent
        assert.strict.equal(Object.getPrototypeOf(e2), Object.prototype)
        assert.strict.deepEqual(Object.keys(e2).sort(), ['__proto__', 'constructor', 'hasOwnProperty', 'toString', 'valueOf'])
        for (let ev of Object.keys(e2)) {
            assert.strict.equal(Object.getOwnPropertyDescriptor(e2, ev).value, 2, ev)
        }

        let { log: log3 } = mk('ring', { statsKeep: 1000 })
        errs(log3, 2500)
        let st3 = log3.getStats()
        assert.strict.equal(st3.recent.length, 1000, 'recent至多statsKeep則')
        assert.strict.equal(st3.recent[0].msg, 'm1501')
        assert.strict.equal(st3.recent[999].msg, 'm2500')
        assert.strict.equal(st3.errorCount, 2500)
    })

    it('R23: getStats回傳快照(每次為新物件, 修改不影響內部), 可JSON往返', function() {
        let { log } = mk('snapshot')
        errs(log, 2)
        let a = log.getStats()
        let b = log.getStats()
        assert.ok(a !== b && a.count !== b.count && a.recent !== b.recent && a.recent[0] !== b.recent[0] && a.errorByEvent !== b.errorByEvent)
        assert.strict.deepEqual(JSON.parse(JSON.stringify(a)), a)
        a.count.error = 99
        a.errorCount = 99
        a.errorByEvent.hack = 1
        a.recent[0].msg = 'hacked'
        a.recent.push({ level: 'error', event: 'x', msg: 'x', time: 0 })
        let c = log.getStats()
        assert.strict.deepEqual(c, b, '修改回傳值不得影響內部統計')
        errs(log, 1, 'z')
        assert.strict.equal(log.getStats().errorCount, 3)
    })

    it('R23: resetStats將全部統計歸零並重設startTime(之後重新統計), 回傳undefined, 不影響已寫出之log, clear之後亦可呼叫', async function() {
        let { log, fdLog } = mk('reset', { statsIgnoreEvents: ['ig'] })
        errs(log, 4)
        log.error({ event: 'ig', msg: 'ignored' })
        log.warn({ event: 'w', msg: 'w' })
        let s0 = log.getStats()
        assert.strict.equal(s0.errorCount, 4)
        await new Promise((resolve) => setTimeout(resolve, 5)) //只為使startTime嚴格大於前值, 不用於偵測事件
        let t0 = Date.now()
        assert.strict.equal(log.resetStats(), undefined)
        let t1 = Date.now()
        let s1 = log.getStats()
        assert.ok(s1.startTime >= t0 && s1.startTime <= t1 && s1.startTime > s0.startTime, 'resetStats須重設startTime')
        assert.strict.deepEqual(s1, { startTime: s1.startTime, count: zeroCount, errorCount: 0, errorByEvent: {}, recent: [] })
        errs(log, 1, 'after')
        log.error({ event: 'ig', msg: 'ignored-after' }) //設定(statsIgnoreEvents)於resetStats後仍有效
        let s2 = log.getStats()
        assert.strict.equal(s2.errorCount, 1)
        assert.strict.deepEqual(s2.recent.map((r) => r.msg), ['after1'])
        assert.strict.deepEqual(s2.errorByEvent, { e: 1, ig: 1 })
        await log.clear()
        assert.strict.equal(kit.readLog(fdLog).rows.length, 8, 'resetStats不影響寫出: 4+1(ig)+1(warn)+1(after)+1(ig-after)')
        log.resetStats() //clear之後亦可呼叫
        assert.strict.equal(log.getStats().errorCount, 0)
        assert.strict.deepEqual(log.getStats().count, zeroCount)
    })

    it('R23: 統計不改變寫出內容與事件: log檔各列只含呼叫端給之欄位, 各等級事件payload仍為{ args }且args原樣, 不改動呼叫端之物件', async function() {
        let { log, fdLog } = mk('nochange')
        let seen = []
        for (let k of levels) {
            log.on(k, (p) => seen.push([k, Object.keys(p), p.args.length]))
        }
        let o1 = { event: 'i1', msg: 'm-info' }
        let o2 = { event: 'e2', msg: 'm-error', code: 500 }
        let got = []
        log.on('error', (p) => {
            got.push(p.args[0])
        })
        log.info(o1)
        log.warn({ event: 'w1', msg: 'm-warn' })
        log.error(o2)
        log.fatal({ event: 'f1', msg: 'm-fatal', pw: 'password=zzz' })
        log.debug({ event: 'd1', msg: 'm-debug' })
        log.getStats()
        log.resetStats()
        log.error({ event: 'e3', msg: 'm-error-3' }, 'second')
        await log.clear()
        assert.ok(got[0] === o2, 'error事件之args須為呼叫端傳入之同一物件')
        assert.strict.deepEqual(o1, { event: 'i1', msg: 'm-info' }, '不得改動呼叫端之物件')
        assert.strict.deepEqual(o2, { event: 'e2', msg: 'm-error', code: 500 })
        assert.strict.deepEqual(seen.map((s) => s[0]), ['info', 'warn', 'error', 'fatal', 'debug', 'error'])
        assert.ok(seen.every((s) => s[1].length === 1 && s[1][0] === 'args'), '事件payload須只有args')
        let rows = kit.readLog(fdLog).rows
        assert.strict.deepEqual(rows.map((r) => [r.level, r.event, r.msg]), [
            [30, 'i1', 'm-info'],
            [40, 'w1', 'm-warn'],
            [50, 'e2', 'm-error'],
            [60, 'f1', 'm-fatal'],
            [50, 'e3', 'second'],
        ], 'debug被pino濾除; 第2引數字串為msg')
        for (let r of rows) {
            let ks = Object.keys(r).filter((k) => !['level', 'time', 'pid', 'hostname', 'event', 'msg', 'code', 'pw'].includes(k))
            assert.strict.deepEqual(ks, [], `log列不得多出統計欄位: ${JSON.stringify(r)}`)
        }
        assert.strict.equal(rows[3].pw, 'password=zzz', 'log檔內容不遮罩(既有行為不變)')
    })

    it('R23: 統計先於emit與寫入pino: error事件之監聽器內已可讀到本次計入之統計, 監聽器拋錯時統計與寫檔仍完成', async function() {
        let { log, fdLog } = mk('listener')
        let seen = []
        log.on('error', () => {
            seen.push(log.getStats().errorCount)
            throw new Error('listener-throws')
        })
        assert.doesNotThrow(() => log.error({ event: 'le', msg: 'm-le' }))
        assert.doesNotThrow(() => log.error({ event: 'le', msg: 'm-le2' }))
        assert.strict.deepEqual(seen, [1, 2], '統計須先於emit記錄')
        assert.strict.equal(log.getStats().errorCount, 2)
        assert.strict.deepEqual(log.getStats().recent.map((r) => r.msg), ['m-le', 'm-le2'])
        await log.clear()
        assert.ok(kit.readLog(fdLog).rows.some((r) => r.level === 50 && r.msg === 'm-le2'))
    })

    it('R23(D4): 統計內部失敗被隔離, 不使log方法拋錯、不影響寫檔, errorCount先於其後之步驟計入(不漏計失敗)', async function() {
        let { log, fdLog } = mk('inject')
        let realSet = Map.prototype.set
        //注入: 對特定event名之errorByEvent.set拋錯(只影響本案之event, pino等其他使用者不受影響)
        // eslint-disable-next-line no-extend-native
        Map.prototype.set = function(k, v) {
            if (k === 'INJECT-FAIL') {
                throw new Error('injected')
            }
            return realSet.call(this, k, v)
        }
        try {
            assert.doesNotThrow(() => log.error({ event: 'INJECT-FAIL', msg: 'm-inject' }))
        }
        finally {
            // eslint-disable-next-line no-extend-native
            Map.prototype.set = realSet
        }
        let st = log.getStats()
        assert.strict.equal(st.count.error, 1)
        assert.strict.equal(st.errorCount, 1, '失敗前已計入errorCount')
        assert.strict.deepEqual(st.errorByEvent, {})
        assert.strict.deepEqual(st.recent, [])
        errs(log, 1, 'after') //之後之記錄不受影響
        assert.strict.equal(log.getStats().errorCount, 2)
        assert.strict.deepEqual(log.getStats().recent.map((r) => r.msg), ['after1'])
        await log.clear()
        assert.ok(kit.readLog(fdLog).rows.some((r) => r.level === 50 && r.msg === 'm-inject'), 'pino照常寫出')
    })

    it('R23: clear之後仍可getStats與resetStats(輪次結束先clear再讀統計之用法), 多個實例之統計與設定互相獨立', async function() {
        let { log: a } = mk('multi-a')
        let { log: b } = mk('multi-b', { statsKeep: 1, statsIgnoreEvents: ['e'] })
        errs(a, 3, 'a')
        errs(b, 2, 'b')
        b.error({ event: 'other', msg: 'b-other' })
        a.warn({ event: 'w', msg: 'w' })
        await a.clear()
        await b.clear()
        let sa = a.getStats()
        let sb = b.getStats()
        assert.strict.deepEqual(sa.recent.map((r) => r.msg), ['a1', 'a2', 'a3'])
        assert.strict.deepEqual(sb.recent.map((r) => r.msg), ['b-other'])
        assert.strict.deepEqual([sa.errorCount, sb.errorCount, sa.count.warn, sb.count.warn], [3, 1, 1, 0])
        b.resetStats()
        assert.strict.equal(b.getStats().errorCount, 0)
        assert.strict.equal(a.getStats().errorCount, 3, '重設一個實例不影響另一個')
    })

    it('R23(R7): 由目前src建出之dist含getStats與resetStats, 建置無外部模組警告(wsemi之新增引用已內嵌), 可載入並統計、遮罩與略過', async function() {
        let fdPkg = path.join(fdRoot, 'pkg')
        let build = await kit.buildPkg(fdPkg)
        assert.strict.equal(build.code, 0, build.stderr)
        let out = build.stdout + build.stderr
        assert.ok(!/treating it as an external dependency|No name was provided|could not be resolved|Unresolved/i.test(out), `external/globals設定不全時rollup會警告: ${out}`)
        let fpChild = path.join(fdRoot, 'child-dist.cjs')
        fs.writeFileSync(fpChild, `let m = require(process.argv[2])
let WSyslog = typeof m === 'function' ? m : m.default
let log = WSyslog({ fdLog: process.argv[3], interval: 'day', statsIgnoreEvents: ['ig'], statsKeep: '2' })
log.error({ event: 'd', msg: 'dist-err postgres://u:pw99@h/db' })
log.error({ event: 'ig', msg: 'ignored' })
let st = log.getStats()
log.resetStats()
let st2 = log.getStats()
log.clear().then(() => console.log('ST ' + JSON.stringify({ st, st2 })))
`)
        let r = await kit.runNode([fpChild, path.join(fdPkg, 'dist', 'w-syslog.umd.js'), path.join(fdRoot, 'logs-dist')], { cwd: fdPkg, timeout: 30000 })
        assert.strict.equal(r.code, 0, r.stderr)
        let { st, st2 } = JSON.parse(r.stdout.match(/ST (.*)/)[1])
        assert.strict.equal(st.errorCount, 1)
        assert.strict.deepEqual(st.errorByEvent, { d: 1, ig: 1 })
        assert.strict.equal(st.recent.length, 1)
        assert.ok(!st.recent[0].msg.includes('pw99') && st.recent[0].msg.includes('dist-err'), st.recent[0].msg)
        assert.strict.equal(st2.errorCount, 0)
    })

})
