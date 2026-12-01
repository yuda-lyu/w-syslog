# w-syslog
A logger based on pino for nodejs, saving log files by day or hour.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-syslog.svg?style=flat)](https://npmjs.org/package/w-syslog) 
[![license](https://img.shields.io/npm/l/w-syslog.svg?style=flat)](https://npmjs.org/package/w-syslog) 
[![npm download](https://img.shields.io/npm/dt/w-syslog.svg)](https://npmjs.org/package/w-syslog) 
[![npm download](https://img.shields.io/npm/dm/w-syslog.svg)](https://npmjs.org/package/w-syslog) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-syslog.svg)](https://www.jsdelivr.com/package/npm/w-syslog)

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-syslog/WSyslog.html).

## Installation

### Using npm(ES6 module):
```alias
npm i w-syslog
```

#### Example
> **Link:** [[dev source code](https://github.com/yuda-lyu/w-syslog/blob/master/g.mjs)]
```alias
import fs from 'fs'
import _ from 'lodash-es'
import w from 'wsemi'
import WSyslog from './src/WSyslog.mjs'

w.fsCleanFolder('./_logs')

let log = WSyslog()
log.info({ event: 'runner', msg: 'start' })
log.warn({ event: 'monitor-memory', msg: 'usage-high', ratio: 85.4 })
log.error({ event: 'crash', msg: 'db connection', code: 500 })

await log.clear() //顯式關閉, flush殘餘log並終止transport worker, 之後不可再呼叫log方法

let vpfs = w.fsTreeFolder('./_logs', { levelLimit: 1 }) //log檔皆直接位於fdLog下, 只列第1層
// console.log('vpfs', vpfs)

let fp = _.get(vpfs, `0.path`, '')

let jj = fs.readFileSync(fp, 'utf8')
console.log(jj)
// {"level":30,"time":1751780174415,"pid":24144,"hostname":"DESKTOP-6R7USAO","event":"runner","msg":"start"}
// {"level":40,"time":1751780174415,"pid":24144,"hostname":"DESKTOP-6R7USAO","event":"monitor-memory","msg":"usage-high"}
// {"level":50,"time":1751780174415,"pid":24144,"hostname":"DESKTOP-6R7USAO","event":"crash","msg":"db connection","code":500}
```

## Usage
- ES module: `import WSyslog from 'w-syslog'` or `import WSyslog from 'w-syslog/src/WSyslog.mjs'`.
- CommonJS: `const WSyslog = require('w-syslog')` (`main` is `dist/w-syslog.umd.js`).
- Call `await log.clear()` before the process exits to make sure all logs are written. Without `clear()`, pino's exit hook writes the remaining logs on a normal exit or `process.exit()`, but not when the process is killed by a signal or terminated forcibly, so long-running services should `await log.clear()` in their `SIGINT`/`SIGTERM` handlers.
- Do not call any log method after calling `clear()`: a call made while `clear()` is still pending is not written and emits `writeError`, and a call made after `clear()` has resolved makes the host process throw.
- Every logger instance should be cleared; an instance discarded without `clear()` keeps its worker.

## Errors
- `WSyslog()` throws synchronously when `fdLog` can not be created, `timeZone` is not a valid IANA time zone, the transport target `w-syslog/src/formatter.mjs` can not be resolved, or pino has been bundled as its browser build.
- Write failures (for example the log file can not be opened) and transport errors do not terminate the host process. They are written to stderr and emitted as a `writeError` event whose payload is an `Error` object. Listening is optional.
- The `'error'` event, like the other level events (`fatal`, `warn`, `info`, `debug`, `trace`), is only fired by calling the method of the same name, and its payload is `{ args }`; it never carries write failures.
```alias
log.on('writeError', (err) => {
    //write failure or transport error, err is an Error object
})
```
- If `clear()` times out (`timeLimit`, default 60000 ms), the worker is terminated, logs not yet written may be lost, and a notice is written to stderr.

## Run statistics
`log.getStats()` returns a snapshot of what has been logged since the logger was created or since the last `log.resetStats()`, so a batch program can tell at the end of a round whether anything went wrong and why, without wrapping the logger. The statistics live in memory only, are independent of the log files, and do not change what is written or which events are emitted. They are still available after `clear()`.
```alias
let log = WSyslog({ statsKeep: 3, statsIgnoreEvents: ['proc-retry'] })
log.resetStats() //start of a round
log.info({ event: 'runner', msg: 'start' })
log.error({ event: 'proc-retry', msg: 'download failed, will retry' }) //ignored by errorCount and recent
log.error({ event: 'crash', msg: 'db connection' })

let st = log.getStats()
// {
//   startTime: 1764384000000,                       //creation or last resetStats(), epoch ms
//   count: { fatal: 0, error: 2, warn: 0, info: 1, debug: 0, trace: 0 },  //calls per level
//   errorCount: 1,                                  //fatal + error, excluding statsIgnoreEvents
//   errorByEvent: { 'proc-retry': 1, crash: 1 },    //fatal + error per event, including ignored ones
//   recent: [ { level: 'error', event: 'crash', msg: 'db connection', time: 1764384001234 } ]
// }
if (st.errorCount > 0) {
    // st.recent holds the last statsKeep fatal/error records, oldest first
}
```
- `count` counts calls of the level methods, including `debug` and `trace` (which pino filters out at its default level, so they are never written) and calls made after the transport died.
- `errorCount` is the number of `fatal` and `error` calls whose `event` is not in `opt.statsIgnoreEvents`. Ignored events still appear in `count` and `errorByEvent`, but never in `errorCount` or `recent`, so a flood of retryable failures can not push the real error out of `recent`. An ignored name is compared with the whole `event` string.
- `errorByEvent` is keyed by the `event` field of the logged object (an empty string when there is none). At most 100 distinct events are kept, the rest are added up under `'(other)'`.
- `recent` keeps the last `opt.statsKeep` (integer 0 to 1000, default 3) `fatal`/`error` records as `{ level, event, msg, time }`. `msg` is the string pino writes as `msg` (the second argument if given, else the `msg` field, else the message of the `err` field; an `Error` as first argument gives its message), converted to a string; the printf-style interpolation of pino (`%s`) is not applied. `event` and `msg` are passed through wsemi `maskDiagText` (credentials such as URL user info, `password=`, `token:` and Bearer values only) and then cut to 100 and 200 characters, with `...` at the cut. The log files themselves are not masked.
- `opt.statsKeep` and `opt.statsIgnoreEvents`: a value that is not as expected (for example a negative number, or an array containing a non-string) is treated as not given and the default is used; a bad element makes the whole `statsIgnoreEvents` count as not given, so no failure is hidden. Pass `debug: true` (and optionally `funLog`) to get a warning that never contains the given value.
- These two keys, `debug` and `funLog` are read with wsemi `getOptReader`: only when `opt` is a plain object (its prototype is `Object.prototype` or `null`), only as its own properties, and each key once. Keys inherited from a prototype, or given on an `opt` that is not a plain object (a class instance, for example), are treated as not given. A key whose reading throws (a throwing getter) is treated as not given too, and with `debug: true` it is warned like an unexpected value.
- `getStats()` returns a new object on every call, so it can be modified or serialized (for example into a state file) without affecting the logger. The object passed to a log method is read once more by the statistics (`event`, `msg`, `err.message`), so an accessor property is read one extra time.

## Bundling
- Bundling w-syslog into a downstream bundle with w-package-tools `rollupFile` is supported. List `pino` as external (bundling pino itself is not supported, see pino `docs/bundling.md`), and listing `module` and `worker_threads` as external is recommended.
- w-syslog must stay installed, so that `w-syslog/src/formatter.mjs` (the transport worker target) can be resolved from the bundle location or the working directory.
- Other bundlers and pnpm/Yarn PnP layouts are not verified.

## Notes
- Use a dedicated `fdLog` for each logger instance: `cleanLogs` deletes the files matching the date pattern in that folder, and concurrent writers to the same folder may interleave lines.
- Old log files beyond `numKeep` are deleted, each with a `'delete'` event (payload `{ fp, fn }`), first on the next event loop turn after `WSyslog()` returns and then every hour, so a listener attached right after creation also receives the first deletions. Calling `clear()` stops the automatic cleanup; if it is called before the first cleanup has run, that cleanup is skipped. Calling `log.cleanLogs()` runs a cleanup at any time.
- `fdLog` is resolved to an absolute path when the logger is created, so a later `process.chdir()` does not affect it.
- If `fdLog` is a symlink or junction, `cleanLogs` follows it and deletes old files according to `numKeep`.