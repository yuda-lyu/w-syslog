import fs from 'fs'
import path from 'path'
import assert from 'assert'
import { spawnSync } from 'child_process'
import { fileURLToPath } from 'url'
import kit from './tools/kit.mjs'
import WSyslog from '../src/WSyslog.mjs'


//日期鍵(log檔名)之時區(規則帳本R12、R24): 檔名之日期與小時為opt.timeZone(未給為系統時區)之牆鐘, 與系統時區無關,
//含系統時區有夏令時間(春季空窗、秋季重複小時)而opt.timeZone相異之情形(2026-12-05 盤查發現: 台北牆鐘T02落於系統America/New_York之空窗, 舊版以dayjs組鍵得T03)
//系統時區以子程序之env.TZ指定(fixtures/dst-key.mjs於假時鐘下以formatter建檔, 回傳檔名), 並斷言偏移確已生效; 標準答案取自Intl toLocaleString('sv-SE'), 與實作(wsemi datems2strTZ)為不同之呼叫路徑


let fdRoot = kit.fdTmp('unit-timeZoneDst')
let fpFx = fileURLToPath(new URL('./fixtures/dst-key.mjs', import.meta.url))
let fpFormatter = path.join(kit.fdRepo, 'src', 'formatter.mjs')


//各系統時區於2026-01-15與2026-07-15之getTimezoneOffset(分鐘), 供斷言子程序之TZ確已生效(時區名稱打錯時node靜默當UTC)
let SYS_OFF = {
    'America/New_York': [300, 240],
    'Europe/London': [0, -60],
    'Asia/Taipei': [-480, -480],
    'UTC': [0, 0],
    'Australia/Lord_Howe': [-660, -630],
    'Pacific/Apia': [-780, -780],
}


let seq = 0


//runKeys, 以子程序(env.TZ為tzSys)於假時鐘下對cases各建一次formatter, 回傳各案之檔名; cases為[{ ms, interval, timeZone }]
//fast為true時不真的建檔(fixture攔截fs.createWriteStream只記檔名), 供大量案之格網; 預設每案真的建資料夾與檔案
function runKeys(tzSys, cases, fast = false) {
    seq++
    let fdBase = path.join(fdRoot, `r${seq}`)
    let fpIn = path.join(fdRoot, `in${seq}.json`)
    fs.writeFileSync(fpIn, JSON.stringify({ fpFormatter, fdBase, fast, cases }))
    let r = spawnSync(process.execPath, [fpFx, fpIn], { env: { ...process.env, TZ: tzSys }, windowsHide: true, encoding: 'utf8', timeout: 90000, maxBuffer: 64 * 1024 * 1024 })
    assert.strict.equal(r.status, 0, `子程序須正常結束: ${r.stderr}`)
    let o = JSON.parse(r.stdout.trim().split('\n').pop())
    assert.ok(o.offJan === SYS_OFF[tzSys][0] && o.offJul === SYS_OFF[tzSys][1], `前提: 子程序之系統時區須為${tzSys}(偏移${SYS_OFF[tzSys]}), 實得[${o.offJan},${o.offJul}]`)
    //前提: America/New_York之本機牆鐘2026-03-08 02:30不存在(被往後推為03:30), 其餘時區該牆鐘存在
    assert.strict.equal(o.gapHour, tzSys === 'America/New_York' ? 3 : 2, `前提: 系統時區${tzSys}於2026-03-08 02:30之空窗狀態`)
    //前提: Pacific/Apia之本機日期2011-12-30整日不存在(被往後推為31日), 其餘時區該日存在
    assert.strict.equal(o.skipDay, tzSys === 'Pacific/Apia' ? 31 : 30, `前提: 系統時區${tzSys}於2011-12-30之跳日狀態`)
    o.fdBase = fdBase
    return o
}


//wallOf, 標準答案: 時刻x於時區tz之牆鐘'YYYY-MM-DD HH:mm:ss'(Intl.DateTimeFormat之format, 語系sv-SE; 與實作所用之wsemi datems2strTZ為不同之呼叫路徑: 後者經formatToParts組欄位); 格式器依時區快取
let dtfs = new Map()
let wallOf = (x, tz) => {
    let f = dtfs.get(tz)
    if (f === undefined) {
        f = new Intl.DateTimeFormat('sv-SE', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
        dtfs.set(tz, f)
    }
    return f.format(x)
}


//wallMs, 牆鐘字串視為UTC之毫秒數(取至秒)
let wallMs = (w) => {
    let [d, t] = w.split(' ')
    let [Y, M, D] = d.split('-').map(Number)
    let [h, mi, s] = t.split(':').map(Number)
    return Date.UTC(Y, M - 1, D, h, mi, s)
}


//offOf, 時區tz於時刻x之偏移毫秒(東為正)
let offOf = (x, tz) => wallMs(wallOf(x, tz)) - Math.floor(x / 1000) * 1000


//keyOf, 標準答案之檔名
let keyOf = (x, tz, interval) => {
    let w = wallOf(x, tz)
    return (interval === 'hr' ? `${w.slice(0, 10)}T${w.slice(11, 13)}` : w.slice(0, 10)) + '.log'
}


//transitions, 時區tz於[t0, t1)內偏移改變之時刻(毫秒精度, 取偏移已改變之第一毫秒)
let trCache = new Map()
let transitions = (tz, t0, t1) => {
    let ck = `${tz}|${t0}|${t1}`
    if (trCache.has(ck)) {
        return trCache.get(ck)
    }
    let r = []
    trCache.set(ck, r)
    let step = 3600 * 1000
    for (let x = t0; x < t1; x += step) {
        if (offOf(x, tz) !== offOf(x + step, tz)) {
            let lo = x
            let hi = x + step
            while (hi - lo > 1) {
                let mid = Math.floor((lo + hi) / 2)
                if (offOf(mid, tz) === offOf(lo, tz)) {
                    lo = mid
                }
                else {
                    hi = mid
                }
            }
            r.push(hi)
        }
    }
    return r
}


//existsIn, 牆鐘w(視為UTC之毫秒)於時區tz是否存在(空窗之牆鐘不存在; 重複小時之牆鐘存在兩次)
let existsIn = (w, tz) => {
    let x = w - offOf(w, tz)
    return wallMs(wallOf(x, tz)) === w
}


let iso = (s) => Date.parse(s)


describe('WSyslog 日期鍵之時區(R12): 系統時區有夏令時間而opt.timeZone相異', function() {

    before(function() {
        kit.rmrf(fdRoot)
        fs.mkdirSync(fdRoot, { recursive: true })
    })

    after(function() {
        kit.rmrf(fdRoot)
    })

    it('R12: 系統時區America/New_York(春季空窗), timeZone為Asia/Taipei: 台北牆鐘02:00~02:59:59.999(落於系統空窗那一小時)之hr檔名為T02, 前後一小時為T01、T03', function() {
        let ms = [
            ['2026-03-07T17:59:59.999Z', '2026-03-08T01.log'], //台北01:59:59.999
            ['2026-03-07T18:00:00.000Z', '2026-03-08T02.log'], //台北02:00:00.000
            ['2026-03-07T18:30:00.000Z', '2026-03-08T02.log'], //台北02:30
            ['2026-03-07T18:59:59.999Z', '2026-03-08T02.log'], //台北02:59:59.999
            ['2026-03-07T19:00:00.000Z', '2026-03-08T03.log'], //台北03:00:00.000
        ]
        let o = runKeys('America/New_York', ms.map(([s]) => ({ ms: iso(s), interval: 'hr', timeZone: 'Asia/Taipei' })))
        assert.strict.deepEqual(o.keys, ms.map(([, k]) => k))
    })

    it('R12: 同上(系統America/New_York、timeZone Asia/Taipei)之day模式, 春季空窗那一小時之日期鍵為當日', function() {
        let o = runKeys('America/New_York', [
            { ms: iso('2026-03-07T18:30:00.000Z'), interval: 'day', timeZone: 'Asia/Taipei' },
            { ms: iso('2026-03-07T15:59:59.999Z'), interval: 'day', timeZone: 'Asia/Taipei' }, //台北2026-03-07 23:59:59.999
            { ms: iso('2026-03-07T16:00:00.000Z'), interval: 'day', timeZone: 'Asia/Taipei' }, //台北2026-03-08 00:00:00
        ])
        assert.strict.deepEqual(o.keys, ['2026-03-08.log', '2026-03-07.log', '2026-03-08.log'])
    })

    it('R12: 系統America/New_York、timeZone Asia/Taipei, 秋季重複小時(系統2026-11-01 01:00~02:00)對應之台北牆鐘01:30、前後各一小時之hr檔名為T01、T00、T02', function() {
        let o = runKeys('America/New_York', [
            { ms: iso('2026-10-31T17:30:00.000Z'), interval: 'hr', timeZone: 'Asia/Taipei' }, //台北2026-11-01 01:30
            { ms: iso('2026-10-31T16:30:00.000Z'), interval: 'hr', timeZone: 'Asia/Taipei' }, //台北00:30
            { ms: iso('2026-10-31T18:30:00.000Z'), interval: 'hr', timeZone: 'Asia/Taipei' }, //台北02:30
            { ms: iso('2026-10-31T15:59:59.999Z'), interval: 'day', timeZone: 'Asia/Taipei' }, //台北2026-10-31 23:59:59.999
            { ms: iso('2026-10-31T16:00:00.000Z'), interval: 'day', timeZone: 'Asia/Taipei' }, //台北2026-11-01 00:00:00
        ])
        assert.strict.deepEqual(o.keys, ['2026-11-01T01.log', '2026-11-01T00.log', '2026-11-01T02.log', '2026-10-31.log', '2026-11-01.log'])
    })

    it('R12: timeZone與系統時區相同(America/New_York), 跨春季空窗與秋季重複小時: 空窗前T01、空窗後T03, 重複小時之兩次(EDT、EST)皆為T01', function() {
        let ms = [
            ['2026-03-08T06:59:59.999Z', '2026-03-08T01.log'], //01:59:59.999 EST
            ['2026-03-08T07:00:00.000Z', '2026-03-08T03.log'], //03:00:00 EDT(02:xx不存在)
            ['2026-03-08T07:30:00.000Z', '2026-03-08T03.log'],
            ['2026-11-01T05:30:00.000Z', '2026-11-01T01.log'], //01:30 EDT(第一次)
            ['2026-11-01T06:30:00.000Z', '2026-11-01T01.log'], //01:30 EST(第二次)
            ['2026-11-01T07:00:00.000Z', '2026-11-01T02.log'], //02:00 EST
        ]
        let o = runKeys('America/New_York', ms.map(([s]) => ({ ms: iso(s), interval: 'hr', timeZone: 'America/New_York' })))
        assert.strict.deepEqual(o.keys, ms.map(([, k]) => k))
    })

    it('R12: timeZone未給(null)用系統時區(America/New_York): 跨春季空窗與秋季重複小時之hr檔名與day檔名', function() {
        let ms = [
            ['2026-03-08T06:59:59.999Z', '2026-03-08T01.log', '2026-03-08.log'],
            ['2026-03-08T07:00:00.000Z', '2026-03-08T03.log', '2026-03-08.log'],
            ['2026-11-01T05:30:00.000Z', '2026-11-01T01.log', '2026-11-01.log'],
            ['2026-11-01T06:30:00.000Z', '2026-11-01T01.log', '2026-11-01.log'],
            ['2026-03-08T04:59:59.999Z', '2026-03-07T23.log', '2026-03-07.log'], //系統23:59:59.999(前一日)
            ['2026-03-08T05:00:00.000Z', '2026-03-08T00.log', '2026-03-08.log'], //系統00:00:00
        ]
        let cases = []
        for (let [s] of ms) {
            cases.push({ ms: iso(s), interval: 'hr', timeZone: null })
            cases.push({ ms: iso(s), interval: 'day', timeZone: null })
        }
        let o = runKeys('America/New_York', cases)
        assert.strict.deepEqual(o.keys, ms.flatMap(([, h, d]) => [h, d]))
    })

    it('R12: 系統時區無夏令(Asia/Taipei、UTC)而timeZone有夏令(America/New_York)與系統時區之日界不同: 檔名取timeZone之牆鐘', function() {
        for (let sys of ['Asia/Taipei', 'UTC']) {
            let o = runKeys(sys, [
                { ms: iso('2026-03-08T06:59:59.999Z'), interval: 'hr', timeZone: 'America/New_York' },
                { ms: iso('2026-03-08T07:00:00.000Z'), interval: 'hr', timeZone: 'America/New_York' },
                { ms: iso('2026-03-08T04:59:59.999Z'), interval: 'day', timeZone: 'America/New_York' }, //紐約2026-03-07 23:59:59.999
                { ms: iso('2026-03-08T05:00:00.000Z'), interval: 'day', timeZone: 'America/New_York' }, //紐約2026-03-08 00:00:00
            ])
            assert.strict.deepEqual(o.keys, ['2026-03-08T01.log', '2026-03-08T03.log', '2026-03-07.log', '2026-03-08.log'], `系統時區${sys}`)
        }
    })

    it('R12: 系統時區整日被跳過(Pacific/Apia之2011-12-30), timeZone為Asia/Taipei或America/New_York: day與hr檔名取timeZone之牆鐘(2011-12-30), 不被推到31日', function() {
        let o = runKeys('Pacific/Apia', [
            { ms: iso('2011-12-30T04:00:00.000Z'), interval: 'day', timeZone: 'Asia/Taipei' }, //台北2011-12-30 12:00
            { ms: iso('2011-12-30T04:00:00.000Z'), interval: 'hr', timeZone: 'Asia/Taipei' },
            { ms: iso('2011-12-30T12:00:00.000Z'), interval: 'day', timeZone: 'Asia/Taipei' }, //台北2011-12-30 20:00
            { ms: iso('2011-12-30T12:00:00.000Z'), interval: 'day', timeZone: 'America/New_York' }, //紐約2011-12-30 07:00
            { ms: iso('2011-12-30T09:59:59.999Z'), interval: 'day', timeZone: 'Pacific/Apia' }, //Apia(UTC-10)2011-12-29 23:59:59.999(跳日前最後一毫秒)
            { ms: iso('2011-12-30T10:00:00.000Z'), interval: 'day', timeZone: 'Pacific/Apia' }, //Apia(UTC+14)2011-12-31 00:00:00
            { ms: iso('2011-12-30T10:00:00.000Z'), interval: 'day', timeZone: null }, //未給: 系統Apia
        ])
        assert.strict.deepEqual(o.keys, ['2011-12-30.log', '2011-12-30T12.log', '2011-12-30.log', '2011-12-30.log', '2011-12-29.log', '2011-12-31.log', '2011-12-31.log'])
    })

    it('R12: 各系統時區(含半小時夏令之Australia/Lord_Howe)x各timeZone x day/hr x(隨機、轉換點前後、系統空窗與重複小時之牆鐘)之檔名皆等於timeZone之牆鐘, 且網格含系統空窗內之牆鐘(鑑別前提)', function() {
        this.timeout(180000)
        let targets = [null, 'Asia/Taipei', 'UTC', 'America/New_York', 'Europe/London', 'Australia/Lord_Howe', 'Asia/Kathmandu']
        let T0 = Date.UTC(2026, 0, 1)
        let T1 = Date.UTC(2027, 0, 1)
        let nGap = {}
        for (let sys of Object.keys(SYS_OFF)) {
            let cases = []
            let seed = 7
            let rnd = () => {
                seed = (seed * 1664525 + 1013904223) % 4294967296
                return seed / 4294967296
            }
            for (let tgt of targets) {
                let tz = tgt === null ? sys : tgt
                let xs = new Set()
                //隨機(2024~2028)
                for (let i = 0; i < 12; i++) {
                    xs.add(Math.floor(Date.UTC(2024, 0, 1) + rnd() * (Date.UTC(2029, 0, 1) - Date.UTC(2024, 0, 1))))
                }
                //timeZone自身與系統時區於2026年之轉換點前後
                for (let z of [tz, sys]) {
                    for (let T of transitions(z, T0, T1)) {
                        for (let d of [-3600000, -1, 0, 1, 1800000, 3600000]) {
                            xs.add(T + d)
                        }
                    }
                }
                //系統時區轉換點周邊之牆鐘(空窗與重複小時), 反求timeZone對應之時刻
                for (let T of transitions(sys, T0, T1)) {
                    let wallT = T + offOf(T - 1, sys)
                    for (let dw of [-3600000, -1800000, 0, 1800000, 3599999, 3600000, 7200000]) {
                        let w = wallT + dw
                        let x = w - offOf(w, tz)
                        x = w - offOf(x, tz)
                        xs.add(x)
                        if (!existsIn(wallMs(wallOf(x, tz)), sys)) {
                            nGap[sys] = (nGap[sys] || 0) + 1
                        }
                    }
                }
                //系統時區整日被跳過者(Pacific/Apia 2011-12-30)周邊之時刻
                for (let s of ['2011-12-29T09:59:59.999Z', '2011-12-29T18:00:00Z', '2011-12-30T04:00:00Z', '2011-12-30T09:59:59.999Z', '2011-12-30T10:00:00Z', '2011-12-30T12:00:00Z', '2011-12-31T09:00:00Z']) {
                    let x = Date.parse(s)
                    xs.add(x)
                    if (!existsIn(wallMs(wallOf(x, tz)), sys)) {
                        nGap[sys] = (nGap[sys] || 0) + 1
                    }
                }
                for (let x of xs) {
                    cases.push({ ms: x, interval: 'hr', timeZone: tgt })
                    cases.push({ ms: x, interval: 'day', timeZone: tgt })
                }
            }
            let o = runKeys(sys, cases, true)
            assert.strict.equal(o.keys.length, cases.length)
            let bad = []
            for (let i = 0; i < cases.length; i++) {
                let c = cases[i]
                let want = keyOf(c.ms, c.timeZone === null ? sys : c.timeZone, c.interval)
                if (o.keys[i] !== want) {
                    bad.push(`${new Date(c.ms).toISOString()} ${c.interval} tz=${c.timeZone} 得${o.keys[i]} 應${want}`)
                }
            }
            assert.strict.deepEqual(bad.slice(0, 5), [], `系統時區${sys}: ${bad.length}/${cases.length}案檔名與timeZone之牆鐘不符`)
        }
        //鑑別前提: 有夏令之系統時區, 網格內須有牆鐘落於系統空窗者(無此則舊版之偏移測不到)
        for (let sys of ['America/New_York', 'Europe/London', 'Australia/Lord_Howe', 'Pacific/Apia']) {
            assert.ok((nGap[sys] || 0) >= 1, `前提: 系統時區${sys}之網格須含落於系統空窗之牆鐘, 實得${nGap[sys] || 0}`)
        }
    })

    it('R12: formatter被直接以無效timeZone呼叫時建立即拋錯(不得以空鍵建出".log"), 且不建立任何log檔', function() {
        let o = runKeys('America/New_York', [
            { ms: iso('2026-03-08T07:30:00.000Z'), interval: 'hr', timeZone: 'Not/AZone' },
            { ms: iso('2026-03-08T07:30:00.000Z'), interval: 'day', timeZone: 'Not/AZone' },
        ])
        for (let i = 0; i < 2; i++) {
            assert.ok(o.keys[i].startsWith('THROW:'), `案${i}須拋錯, 實得[${o.keys[i]}]`)
            assert.strict.deepEqual(fs.readdirSync(path.join(o.fdBase, `c${i}`)), [], `案${i}不得建立任何檔`)
        }
        assert.strict.equal(o.keys[0], 'THROW:w-syslog formatter: invalid timeZone')
        assert.ok(!o.keys[0].includes('Not/AZone'), '訊息不得含輸入值')
    })

    it('R12、R24: WSyslog()接受之時區名稱(大小寫別名、Etc/GMT、UTC偏移寫法)formatter皆建得出鍵(接受與使用同一判準), 前後空白或換行者拒收', async function() {
        let oks = ['UTC', 'utc', 'asia/taipei', 'Etc/GMT+5', 'America/New_York', '+08:00']
        let nx = 0
        for (let tz of oks) {
            let fd = path.join(fdRoot, `ok-${nx++}`)
            let log = WSyslog({ fdLog: fd, interval: 'hr', timeZone: tz })
            log.info({ event: 'tz', msg: 'check' })
            await log.clear()
            let fns = fs.readdirSync(fd).filter((fn) => /^\d{4}-\d{2}-\d{2}T\d{2}\.log$/.test(fn))
            //formatter於初始化與第一次寫入各取一次現在時刻, 兩者之間可能跨整點而建出前後兩個hr檔(真實時鐘, 機率極小), 故容忍1~2檔; 寫入之筆須落在其中某檔
            assert.ok(fns.length >= 1 && fns.length <= 2, `timeZone[${tz}]須建出1個hr檔(跨整點時至多2個), 實得${JSON.stringify(fs.readdirSync(fd))}`)
            //檔名之小時取自timeZone之牆鐘(容忍初始化、寫入與核對之間跨整點: 現在與前一小時)
            let wants = [Date.now(), Date.now() - 3600000].map((x) => keyOf(x, tz, 'hr'))
            for (let fn of fns) {
                assert.ok(wants.includes(fn), `timeZone[${tz}]之檔名[${fn}]須為其牆鐘[${wants}]`)
            }
            assert.ok(kit.readLog(fd).rows.some((r) => r.msg === 'check'), `timeZone[${tz}]寫入之筆須落地`)
        }
        for (let tz of [' UTC', 'UTC ', 'Asia/Taipei\n', 'Asia/Taipei\0']) {
            assert.throws(() => {
                WSyslog({ fdLog: path.join(fdRoot, `bad-${nx++}`), timeZone: tz })
            }, /invalid opt\.timeZone/, `timeZone[${JSON.stringify(tz)}]須拒收`)
        }
    })

})
