import fs from 'fs'
import path from 'path'
import assert from 'assert'
import { Writable } from 'stream'
import kit from './tools/kit.mjs'
import formatter from '../src/formatter.mjs'


//直接呼叫formatter驗寫檔失敗之記錄(規則帳本R8規則五、R15、R25): 於同一行程內替換fs之開檔、關檔或內層串流, 故失敗之時序與內容為確定; 經worker與主緒之端到端情形見unit-exit.test.mjs


let fdRoot = kit.fdTmp('unit-formatterFail')


//readSab, 依跨版契約(R6)之格式讀寫檔失敗之共享記憶體
function readSab(sabFail) {
    let ia = new Int32Array(sabFail, 0, 2)
    let nByte = Atomics.load(ia, 1)
    let rs = nByte > 0 ? JSON.parse(Buffer.from(sabFail, 8, nByte).toString('utf8')) : []
    return { nFail: Atomics.load(ia, 0), nByte, rs }
}


function mkErr(message, info = {}) {
    return Object.assign(new Error(message), { code: 'ETEST', syscall: 'write' }, info)
}


//runFails, 直接呼叫formatter並替換其內層串流, 使各筆寫入依序以errs失敗; 回傳console.error之各次引數
async function runFails(name, errs, sabFail) {
    let raw = { createWriteStream: fs.createWriteStream, error: console.error }
    let lines = []
    let k = 0
    console.error = (...args) => lines.push(args)
    fs.createWriteStream = () => new Writable({
        write(chunk, encoding, callback) {
            callback(errs[k++])
        },
    })
    try {
        let stream = await formatter({ fdLog: path.join(fdRoot, name), interval: 'day', timeZone: 'UTC', sabFail })
        for (let i = 0; i < errs.length; i++) {
            await new Promise((resolve) => stream.write('x\n', resolve))
            await new Promise((resolve) => setImmediate(resolve)) //待內層'error'發出, 下一筆才重開檔
        }
        await new Promise((resolve) => stream.end(resolve))
    }
    finally {
        fs.createWriteStream = raw.createWriteStream
        console.error = raw.error
    }
    assert.strict.equal(k, errs.length, '前提: 每筆各失敗一次')
    return lines
}


describe('formatter write failures', function() {

    before(function() {
        kit.rmrf(fdRoot)
    })

    after(function() {
        kit.rmrf(fdRoot)
    })

    it('K16(R8、R15): 外層end回呼於全部內層串流(含切檔時已結束之舊檔)關閉之後, 關閉時才失敗者各回報一次, 不傳給外層', async function() {
        let fd = path.join(fdRoot, 'close')
        let fns = ['2026-01-01T00.log', '2026-01-01T01.log']
        let sabFail = new SharedArrayBuffer(16 * 1024)
        let hs = new Map() //handle -> 檔名; 號碼會重用, 故關閉時移除
        let closed = []
        let now = Date.UTC(2026, 0, 1, 0, 30)
        let raw = { now: Date.now, open: fs.open, close: fs.close, error: console.error }
        let lines = []
        let errOuter = []
        let atEnd = null
        Date.now = () => now
        console.error = (...args) => lines.push(args)
        fs.open = (fp, ...rest) => {
            let cb = rest.pop()
            raw.open(fp, ...rest, (err, h) => {
                if (!err && String(fp).startsWith(fd)) {
                    hs.set(h, path.basename(fp))
                }
                cb(err, h)
            })
        }
        fs.close = (h, cb) => {
            let fn = hs.get(h)
            if (fn === undefined) {
                raw.close(h, cb)
                return
            }
            hs.delete(h)
            //舊檔之關閉晚於現行檔, 只等現行檔者即漏
            raw.close(h, () => setTimeout(() => {
                closed.push(fn)
                cb(Object.assign(new Error(`EIO: close ${fn}`), { code: 'EIO', syscall: 'close' }))
            }, fn === fns[0] ? 400 : 50))
        }
        try {
            let stream = await formatter({ fdLog: fd, interval: 'hr', timeZone: 'UTC', sabFail })
            stream.on('error', (err) => errOuter.push(err))
            await new Promise((resolve) => stream.write('{"msg":"a"}\n', resolve))
            now += 60 * 60 * 1000
            await new Promise((resolve) => stream.write('{"msg":"b"}\n', resolve))
            await new Promise((resolve) => stream.end((err) => {
                atEnd = { err, closed: [...closed], messages: lines.map((a) => a[1].message) }
                resolve()
            }))
        }
        finally {
            Date.now = raw.now
            fs.open = raw.open
            fs.close = raw.close
            console.error = raw.error
        }
        assert.ok(!atEnd.err, `外層之end回呼不可帶錯誤: ${atEnd.err}`)
        assert.strict.deepEqual(errOuter, [])
        assert.strict.deepEqual(atEnd.closed, [fns[1], fns[0]], '外層end回呼時全部檔案須已關閉')
        assert.strict.deepEqual(atEnd.messages, [`EIO: close ${fns[1]}`, `EIO: close ${fns[0]}`], '外層end回呼時須已各回報一次')
        assert.strict.deepEqual(readSab(sabFail).rs.map((r) => [r.i, r.code, r.syscall]), [[1, 'EIO', 'close'], [2, 'EIO', 'close']])
        assert.strict.equal(fs.readFileSync(path.join(fd, fns[0]), 'utf8'), '{"msg":"a"}\n')
        assert.strict.equal(fs.readFileSync(path.join(fd, fns[1]), 'utf8'), '{"msg":"b"}\n')
    })

    it('K16(R8): 共享記憶體容不下最近8次失敗時捨最舊者, 內容恆為可解析之JSON且次數照計', async function() {
        //各欄皆為JSON須跳脫之字元(1字元占6位元組), 每次約12KB, 主緒所給之64KB容不下8次
        let s = String.fromCharCode(1).repeat(500)
        let errs = Array.from({ length: 8 }, () => mkErr(s, { code: s, syscall: s, path: s }))
        let sabFail = new SharedArrayBuffer(64 * 1024)
        let lines = await runFails('escape', errs, sabFail)
        assert.strict.equal(lines.length, 8)
        let { nFail, rs } = readSab(sabFail)
        assert.strict.equal(nFail, 8)
        assert.strict.deepEqual(rs.map((r) => r.i), [4, 5, 6, 7, 8])
        assert.ok(rs.every((r) => r.message === s && r.code === s && r.syscall === s && r.path === s), '所留各次之內容須完整')
    })

    it('K16(R8): 共享記憶體恰容得下者不捨, 少1位元組即捨最舊1次(以位元組計而非字元數)', async function() {
        let errs = () => [1, 2, 3].map((i) => mkErr('失敗'.repeat(20) + i))
        let sabBig = new SharedArrayBuffer(16 * 1024)
        await runFails('fit', errs(), sabBig)
        let { nByte } = readSab(sabBig)
        for (let [d, is] of [[0, [1, 2, 3]], [-1, [2, 3]]]) {
            let sabFail = new SharedArrayBuffer(8 + nByte + d)
            await runFails('fit', errs(), sabFail)
            let { nFail, rs } = readSab(sabFail)
            assert.strict.equal(nFail, 3, `${d}`)
            assert.strict.deepEqual(rs.map((r) => r.i), is, `${d}`)
        }
    })

    it('K16(R8): 容得下時留最近8次; 只容得下1次者留最近1次', async function() {
        let sabFail = new SharedArrayBuffer(16 * 1024)
        await runFails('keep', Array.from({ length: 10 }, (v, k) => mkErr('e' + k)), sabFail)
        assert.strict.equal(readSab(sabFail).nFail, 10)
        assert.strict.deepEqual(readSab(sabFail).rs.map((r) => r.i), [3, 4, 5, 6, 7, 8, 9, 10])

        let sabOne = new SharedArrayBuffer(16 * 1024)
        await runFails('keep-one', [mkErr('e1')], sabOne)
        let sabFit = new SharedArrayBuffer(8 + readSab(sabOne).nByte)
        await runFails('keep-one', [mkErr('e1'), mkErr('e2')], sabFit)
        assert.strict.equal(readSab(sabFit).nFail, 2)
        assert.strict.deepEqual(readSab(sabFit).rs.map((r) => [r.i, r.message]), [[2, 'e2']])
    })

    it('K16(R8): 1次失敗即容不下者不記入(次數不加), 不影響其後容得下者', async function() {
        let sabBig = new SharedArrayBuffer(16 * 1024)
        await runFails('one', [mkErr('long message')], sabBig)
        let sabFail = new SharedArrayBuffer(8 + readSab(sabBig).nByte - 1)
        let lines = await runFails('one', [mkErr('long message'), mkErr('short')], sabFail)
        assert.strict.equal(lines.length, 2, '未記入者仍寫stderr')
        let { nFail, rs } = readSab(sabFail)
        assert.strict.equal(nFail, 1)
        assert.strict.deepEqual(rs.map((r) => [r.i, r.message]), [[1, 'short']])
    })

    it('K16(R8): 1次失敗即容不下者只略過該次, 先前已記入者於其後之改寫仍保留', async function() {
        let sabFail = new SharedArrayBuffer(1024)
        let lines = await runFails('skip', [mkErr('a'), mkErr('b'), mkErr('x'.repeat(500), { path: 'p'.repeat(500) }), mkErr('c')], sabFail)
        assert.strict.equal(lines.length, 4, '略過者仍寫stderr')
        let { nFail, rs } = readSab(sabFail)
        assert.strict.equal(nFail, 3)
        assert.strict.deepEqual(rs.map((r) => [r.i, r.message]), [[1, 'a'], [2, 'b'], [3, 'c']])
    })

    it('K16(R8): 錯誤之code、syscall、path非字串者記為null, 不影響該次與其後失敗之記錄', async function() {
        let sabFail = new SharedArrayBuffer(16 * 1024)
        let errs = [mkErr('e1', { code: 1n }), mkErr('e2', { syscall: () => {} }), mkErr('e3', { path: Buffer.from('p') }), mkErr('e4', { path: 'p4' })]
        await runFails('types', errs, sabFail)
        let { nFail, rs } = readSab(sabFail)
        assert.strict.equal(nFail, 4)
        assert.strict.deepEqual(rs, [
            { i: 1, message: 'e1', code: null, syscall: 'write', path: null },
            { i: 2, message: 'e2', code: 'ETEST', syscall: null, path: null },
            { i: 3, message: 'e3', code: 'ETEST', syscall: 'write', path: null },
            { i: 4, message: 'e4', code: 'ETEST', syscall: 'write', path: 'p4' },
        ])
    })

    it('K16(R8): 改寫共享記憶體之內容期間位元組數為0(供主緒辨識改寫中), 次數於內容寫完後才加', async function() {
        let sabFail = new SharedArrayBuffer(16 * 1024)
        let ia = new Int32Array(sabFail, 0, 2)
        let seen = []
        let write = Buffer.prototype.write
        Buffer.prototype.write = function(...args) {
            if (this.buffer === sabFail) {
                seen.push([Atomics.load(ia, 0), Atomics.load(ia, 1)])
            }
            return write.apply(this, args)
        }
        try {
            await runFails('order', [mkErr('e1'), mkErr('e2')], sabFail)
        }
        finally {
            Buffer.prototype.write = write
        }
        assert.strict.deepEqual(seen, [[0, 0], [1, 0]])
        assert.strict.deepEqual(readSab(sabFail).rs.map((r) => r.message), ['e1', 'e2'])
    })

})
