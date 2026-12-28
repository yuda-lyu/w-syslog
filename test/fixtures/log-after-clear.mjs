import WSyslog from '../../src/WSyslog.mjs'


//子程序fixture: clear後再寫log兩筆, 預期不寫出且行程不終止(exit code 0)
//argv: [fdLog]


let fdLog = process.argv[2]

let log = WSyslog({ fdLog, interval: 'day' })
log.info({ event: 'probe', msg: 'before-clear' })

await log.clear()

log.info({ event: 'probe', msg: 'after-clear' })
log.info({ event: 'probe', msg: 'after-clear' })

//保持存活讓非同步錯誤有時間浮現; 沒有錯誤者於計時器到期後以exit 0結束
setTimeout(() => {}, 3000)
