import fs from 'fs'
import _ from 'lodash-es'
import w from 'wsemi'
import WSyslog from './src/WSyslog.mjs'


let fdLog = './_logs' //'./_pjs/_logs'
w.fsCleanFolder(fdLog)

let log = WSyslog({
    fdLog,
    interval: 'hr',
})
log.info({ event: 'runner', msg: 'start' })
log.warn({ event: 'monitor-memory', msg: 'usage-high', ratio: 85.4 })
log.error({ event: 'crash', msg: 'db connection', code: 500 })

await log.clear() //顯式關閉, flush殘餘log並終止transport worker, 之後不可再呼叫log方法

let vpfs = w.fsTreeFolder(fdLog, { levelLimit: 1 }) //log檔皆直接位於fdLog下, 只列第1層
// console.log('vpfs', vpfs)

let fp = _.get(vpfs, `0.path`, '')

let jj = fs.readFileSync(fp, 'utf8')
console.log(jj)
// {"level":30,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"runner","msg":"start"}
// {"level":40,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"monitor-memory","msg":"usage-high","ratio":85.4}
// {"level":50,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"crash","msg":"db connection","code":500}


//node g.mjs
