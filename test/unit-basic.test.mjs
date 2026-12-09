import fs from 'fs'
import assert from 'assert'
import _ from 'lodash-es'
import w from 'wsemi'
import WSyslog from '../src/WSyslog.mjs'


describe('WSyslog', function() {

    it('test', async function() {

        w.fsCleanFolder('./_logs')

        let log = WSyslog({ interval: 'hr' })
        log.info({ event: 'runner', msg: 'start' })
        log.warn({ event: 'monitor-memory', msg: 'usage-high', ratio: 85.4 })
        log.error({ event: 'crash', msg: 'db connection', code: 500 })

        //clear呼叫transport.end()(內含flushSync)並等worker退出('close')才resolve, 一般情形下殘餘log已寫出; 但不保證落盤完整:
        //相依thread-stream之end()等worker消化至多10秒即放棄(資料量大且機器過載時遺失, 仍經'close'收尾), 逾timeLimit則終結worker而仍resolve(規則帳本R9);
        //本案僅3筆, 不受影響
        await log.clear()

        let vpfs = w.fsTreeFolder('./_logs', { levelLimit: 1 })
        // console.log('vpfs', vpfs)

        let fp = _.get(vpfs, `0.path`, '')

        let jj = fs.readFileSync(fp, 'utf8')

        let ss = w.sep(jj, '\n')

        let r = _.map(ss, (j) => {
            let v = JSON.parse(j)
            let event = _.get(v, 'event')
            let msg = _.get(v, 'msg')
            return {
                event,
                msg,
            }
        })
        // console.log('r', r)

        let rr = [
            { event: 'runner', msg: 'start' },
            { event: 'monitor-memory', msg: 'usage-high' },
            { event: 'crash', msg: 'db connection' },
        ]

        assert.strict.deepEqual(r, rr)
    })

    after(async function() {
        //clear已保證worker收攤與fd釋放, 直接移除測試資料夾, 不留空殼
        w.fsDeleteFolder('./_logs')
    })

})
