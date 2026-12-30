# w-syslog
A logger based on pino for nodejs, saving log files by day or hour.

![language](https://img.shields.io/badge/language-JavaScript-orange.svg) 
[![npm version](http://img.shields.io/npm/v/w-syslog.svg?style=flat)](https://npmjs.org/package/w-syslog) 
[![license](https://img.shields.io/npm/l/w-syslog.svg?style=flat)](https://npmjs.org/package/w-syslog) 
[![npm download](https://img.shields.io/npm/dt/w-syslog.svg)](https://npmjs.org/package/w-syslog) 
[![npm download](https://img.shields.io/npm/dm/w-syslog.svg)](https://npmjs.org/package/w-syslog) 
[![jsdelivr download](https://img.shields.io/jsdelivr/npm/hm/w-syslog.svg)](https://www.jsdelivr.com/package/npm/w-syslog)

## 定位
Node.js日誌輸出器,依日或時分檔儲存並自動清理舊檔

## 何時用 / 不適用
- 適用:Node.js 常駐服務或批次把結構化 log 依日或時分檔寫入,可指定時區
- 適用:依保留檔數自動刪除舊 log
- 適用:批次結束時以 `getStats()` 判斷本輪有無錯誤
- 不適用:任務狀態、逾時判定與告警,請用 `w-sysstate`
- 不適用:瀏覽器端把資料顯示於網頁,請用 `w-consolelog`
- 不適用:多個實例共用同一 `fdLog`(清理舊檔會刪到彼此之檔,寫入可能交錯)

## API 一覽
<!-- wpt:api:start files=WSyslog.mjs -->

| 名稱 | 參數 | 說明 |
| --- | --- | --- |
| WSyslog | [opt], [opt.fdLog], [opt.interval], [opt.timeZone], [opt.numKeep], [opt.statsKeep], [opt.statsIgnoreEvents], [opt.debug], [opt.funLog] | 輸出log |

<!-- wpt:api:end -->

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

await log.clear() //顯式關閉, flush殘餘log並終止transport worker, 之後呼叫log方法者不寫出(已啟用等級之首次呼叫於stderr告知)

let vpfs = w.fsTreeFolder('./_logs', { levelLimit: 1 }) //log檔皆直接位於fdLog下, 只列第1層
// console.log('vpfs', vpfs)

let fp = _.get(vpfs, `0.path`, '')

let jj = fs.readFileSync(fp, 'utf8')
console.log(jj)
// {"level":30,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"runner","msg":"start"}
// {"level":40,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"monitor-memory","msg":"usage-high","ratio":85.4}
// {"level":50,"time":1751780174415,"pid":24144,"hostname":"example-host","event":"crash","msg":"db connection","code":500}
```

## 用法
```alias
import fs from 'fs'
import WSyslog from 'w-syslog'

let fdLog = './_logs_example'
fs.rmSync(fdLog, { recursive: true, force: true })

let log = WSyslog({ fdLog, interval: 'day' })
log.info({ event: 'runner', msg: 'start' })
log.warn({ event: 'monitor-memory', msg: 'usage-high', ratio: 85.4 })
log.error({ event: 'crash', msg: 'db connection', code: 500 })

let st = log.getStats()
console.log(st.errorCount, st.errorByEvent, st.recent[0].msg)
// => 1 { crash: 1 } db connection

await log.clear() //寫出殘餘log並結束worker, 之後呼叫log方法者不寫出

for (let fn of fs.readdirSync(fdLog)) {
    console.log(fs.readFileSync(`${fdLog}/${fn}`, 'utf8'))
}

fs.rmSync(fdLog, { recursive: true, force: true })
```

## Usage
- ES module: `import WSyslog from 'w-syslog'` or `import WSyslog from 'w-syslog/src/WSyslog.mjs'`.
- CommonJS: `const WSyslog = require('w-syslog')` (`main` is `dist/w-syslog.umd.js`).
- Call `await log.clear()` before the process exits to write the remaining logs. Without `clear()`, pino's exit hook writes them on a normal exit or `process.exit()`, but each of its two steps (`flushSync()` and `end()`) waits for the log worker for at most about 10 seconds, and it does not run when the process is killed by a signal or terminated forcibly, so long-running services should `await log.clear()` in their `SIGINT`/`SIGTERM` handlers. Neither way guarantees that every record was written, see Incomplete writes.
- A log method called after `clear()` was called writes nothing and does not stop the process. The first such call of an instance whose level is enabled (`info` and above; `debug` and `trace` are never written, so they are not reported) writes one line to stderr (`w-syslog: a log method was called after clear(), the log was not written`) and emits one `writeError` with the same text; later calls are silent. The counters of `getStats()` still count them.
- Every logger instance should be cleared; an instance discarded without `clear()` keeps its worker.

## Options
`WSyslog(opt)` reads its options with wsemi `getOptReader`: `opt` must be a plain object (its prototype is `Object.prototype` or `null`), only its own properties are read (keys inherited through the prototype chain are ignored), and each key is read once, `debug` and `funLog` after all others. `undefined` and `null` mean not given.

| Key | Meaning | Given but invalid |
|---|---|---|
| `fdLog` | Folder the log files are written to, and where old files are deleted. Default `'./_logs'`. | Throws (it is a write and delete target): not a string, an empty string, or a string containing NUL. |
| `timeZone` | IANA time zone (for example `'Asia/Taipei'`, `'UTC'`) that decides the file cut boundaries and file names. Default: the system time zone. | Throws (it decides which file a record lands in): not a string, an empty string, or a name `Intl.DateTimeFormat` does not accept. |
| `numKeep` | Number of newest log files the automatic cleanup keeps. Default 365 for `'day'`, 365 * 24 for `'hr'`. | Throws (it decides when files are deleted): not a positive integer. A decimal integer string such as `'30'` is converted. `0`, negative numbers, decimals, `Infinity`, `'0x10'`, integers beyond the safe range are invalid. |
| `interval` | `'day'` or `'hr'`. Default `'day'`. | Treated as not given: `'day'` is used. |
| `statsKeep`, `statsIgnoreEvents` | See Run statistics. | Treated as not given: the defaults are used. |
| `debug`, `funLog` | With `debug: true`, a warning (through `funLog`, else `console.warn`) is written when `interval`, `statsKeep` or `statsIgnoreEvents` is invalid and the default is used. A warning never contains the given value. Each key is warned about only once per process, counted over all loggers and all `funLog` functions, so a second logger with the same invalid key gives no warning. | |

`log.clear(opt)` reads `opt.timeLimit` the same way: an integer from 1 to 2147483647 (milliseconds; a decimal integer string is converted). Anything else (0, a negative number, a decimal, a larger number, `Infinity`, `'0x10'`, a non-number), an `opt` that is not a plain object, or a key whose reading throws counts as not given, and the default 60000 is used; `opt.debug` and `opt.funLog` work as above, including the one warning per process.

Because `fdLog`, `timeZone` and `numKeep` are read strictly, an `opt` that is not a plain object (an array, a string, a class instance, a `Map`, a revoked proxy, ...) makes `WSyslog()` throw. These checks run before anything is created, started or deleted, in the order `fdLog`, `timeZone`, `numKeep`, and before any warning.

## Errors
- `WSyslog()` throws synchronously when `opt` is given but is not a plain object, when `fdLog`, `timeZone` or `numKeep` is given but invalid, when `fdLog` can not be created, when the transport target `w-syslog/src/formatter.mjs` can not be resolved, or when pino has been bundled as its browser build. The messages for invalid options are fixed texts that never contain the given value: `invalid opt: must be a readable object`, `invalid opt.fdLog: must be a non-empty string`, `invalid opt.fdLog: must not contain a NUL character`, `invalid opt.timeZone: must be an IANA time zone name on this runtime, e.g. 'Asia/Taipei'`, `invalid opt.numKeep: must be a positive integer`. When `fdLog` can not be created, the message is `w-syslog: can not create fdLog (code <system error code>)`, for example `(code ENOTDIR)`, or `(exists and is not a folder)` when the path already exists and is not a folder; it never contains the path. The code is shown only when it is a system error name on the allow list of wsemi `getDiagBriefErr` (`ENOENT`, `ENOTDIR`, `EACCES`, `EPERM`, `UNKNOWN`, ...). There is nothing after `fdLog` when the reason has no such code: on Windows, a new folder is refused when a part of the path ends with a dot or a space, or is a reserved device name without an extension (`CON`, `NUL`, ...).
- Write failures (for example the log file can not be opened) and transport errors do not terminate the host process. They are written to stderr and emitted as a `writeError` event whose payload is an `Error` object. Listening is optional.
- The `'error'` event, like the other level events (`fatal`, `warn`, `info`, `debug`, `trace`), is only fired by calling the method of the same name, and its payload is `{ args }`; it never carries write failures.
```alias
log.on('writeError', (err) => {
    //write failure or transport error, err is an Error object
})
```
- An event listener that throws, or that returns a promise which is rejected (an `async` listener), does not affect the other listeners of the event, the log method or the process. The first such failure of a logger writes one line to stderr, `w-syslog: an event listener threw or rejected, later ones of this logger are not reported (<error type and system error code>)`; it does not contain the error message. Handle errors inside the listener if you need them. This applies as long as `log.emit` is not replaced: with a replaced `log.emit`, a listener that throws stops the listeners added after it, and a promise rejected by a listener is an unhandled rejection. To watch the events, use `log.on()` instead of wrapping `log.emit`.
- The `code`, `syscall` and `path` of a `writeError` that reports a failed log file are strings, or `null` when there is none.
- If `clear()` times out (`opt.timeLimit`, default 60000 ms, see Options), the worker is terminated, logs not yet written may be lost, and a notice is written to stderr.

### Incomplete writes
A resolved `clear()` is not a guarantee that every record reached the log file. Records can be missing in these cases, so listen to `writeError` before calling `clear()` if you need to know:

| Case | What you see |
|---|---|
| The log worker can not finish within the 10 seconds thread-stream waits for it (overloaded machine, very slow disk, a worker that has not started yet) | With `clear()`: stderr `w-syslog transport error: ...` and a `writeError` (for example `end() took too long (10s)`). On exit without `clear()`: the exit notice below. |
| `opt.timeLimit` of `clear()` expires | stderr `w-syslog clear: timeout, worker terminated, some logs may be lost` (a `writeError` may follow). |
| Opening, writing or closing a log file fails | stderr `w-syslog formatter error: ...` and a `writeError`, also when `clear()` is called or the process exits right after the failure. Records written to the same file after the failure and before it is reopened are dropped without a further report. |

**Exit notice.** When the process is exiting (it ends by itself or calls `process.exit()`) and w-syslog can not confirm that everything was written, it writes this fixed line to stderr, synchronously and at most once per logger:

```alias
w-syslog: process is exiting before all logs were confirmed written, some logs may be lost; await log.clear() before the process ends
```

- It is printed when thread-stream gives up waiting for the log worker, when a log method of an enabled level (`info` and above) is called after the exit hook has already closed the transport (this can happen in a `process.on('exit')` handler added after the logger was created, depending on whether the log worker was ready), or when such a method is called on a logger that was created inside an `'exit'` handler (such a logger gets no exit hook).
- "Not confirmed" does not prove that records are missing. The line contains no log content and w-syslog does not change the exit code.
- Nothing can be printed when the process is killed by a signal or terminated forcibly.
- Nothing is printed either when an `'exit'` listener added before the logger calls `process.exit()`: the exit hooks after it, including the one that writes the remaining logs, never run.
- A write failure that the main thread has not received before the exit is reported during the `'exit'` event: its stderr line (with the error message only) is written synchronously, and its `writeError` is emitted after the exit hooks that write the remaining logs. The listener is called synchronously, so only synchronous work done in it (for example `fs.writeFileSync`) takes effect, and calling `process.exit()` there skips the `'exit'` listeners added later. Every pending failure is reported; at most the latest 8 keep their details, and the number of earlier ones is written as `w-syslog: N earlier formatter errors not shown`.
- The exit-time report needs a `formatter.mjs` of the same or a newer version: a newer bundled `WSyslog` that resolves an older installed `w-syslog/src/formatter.mjs` stays silent about a failure right before the exit.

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
- `recent` keeps the last `opt.statsKeep` (integer 0 to 1000, default 3) `fatal`/`error` records as `{ level, event, msg, time }`. `msg` is the string pino writes as `msg` (the second argument if given, else the `msg` field, else the message of the `err` field; an `Error` as first argument gives its message; an `Error` given as the second argument or as the `msg` field is written as its message string too, and as `''` when that message is not a string), converted to a string. A `Date`, a boxed value such as `new String('x')`, or an object with a `toJSON` method counts as the value written for it, for `msg` and for `event`; the `toJSON` of the `event` field and of a `msg` given as the `msg` field or as the second argument is called once per record, before the event listeners. When `msg` is taken from the message of the `err` field or of an `Error` given as first argument, the `toJSON` of that message is called again when the message is written under `err` (twice more when it throws or returns a BigInt), so the text under `err` can differ from `msg` if it does not always return the same value. `msg` is `''` when an object, an array or `null` is written (`null` is also written for `NaN` and `Infinity`; an `Error` returned by a `toJSON` is written as an object), and when it has no JSON form (a function or a symbol, written as `""`), and `event` is `''` when something other than a string is written. Two cases are not followed: pino's own joining of further arguments (`%s`, or arguments after an object in the second place), and an object that pino can not serialize because something nested in it throws (pino writes a fixed text for it, `msg` stays `''`). `event` and `msg` are passed through wsemi `maskDiagText` (credentials such as URL user info, `password=`, `token:` and Bearer values only) and then cut to 100 and 200 characters, with `...` at the cut. The log files themselves are not masked.
- `opt.statsKeep` and `opt.statsIgnoreEvents`: a value that is not as expected (for example a negative number, or an array containing a non-string) is treated as not given and the default is used; a bad element makes the whole `statsIgnoreEvents` count as not given, so no failure is hidden. Pass `debug: true` (and optionally `funLog`) to get a warning that never contains the given value (once per key and process, see Options).
- These two keys, `debug` and `funLog` follow the reading rules in Options (plain object only, own properties only, each key once). A key whose reading throws (a throwing getter) is treated as not given too, and with `debug: true` it is warned like an unexpected value.
- `getStats()` returns a new object on every call, so it can be modified or serialized (for example into a state file) without affecting the logger. The object passed to a log method is read once more by the statistics (`event`, `msg`, `err.message`), so an accessor property is read one extra time.

## Bundling
- Bundling w-syslog into a downstream bundle with w-package-tools `rollupFile` is supported. List `pino` as external (bundling pino itself is not supported, see pino `docs/bundling.md`), and listing `module` and `worker_threads` as external is recommended.
- w-syslog must stay installed, so that `w-syslog/src/formatter.mjs` (the transport worker target) can be resolved from the bundle location or the working directory.
- Other bundlers and pnpm/Yarn PnP layouts are not verified.

## Notes
- Use a dedicated `fdLog` for each logger instance: `cleanLogs` deletes the files matching the date pattern in that folder, and concurrent writers to the same folder may interleave lines.
- Old log files beyond `numKeep` are deleted, each with a `'delete'` event (payload `{ fp, fn }`), first on the next event loop turn after `WSyslog()` returns and then every hour, so a listener attached right after creation also receives the first deletions. Calling `clear()` stops the automatic cleanup; if it is called before the first cleanup has run, that cleanup is skipped, and if it is called in a `'delete'` listener during an automatic cleanup, the remaining old files are kept. Calling `log.cleanLogs()` runs a cleanup at any time.
- `fdLog` is resolved to an absolute path when the logger is created, so a later `process.chdir()` does not affect it.
- If `fdLog` is a symlink or junction, `cleanLogs` follows it and deletes old files according to `numKeep`.

## Breaking changes
After 1.0.113 / 晚於 1.0.113:
- A `msg` that is a function is now written as `"msg":""`, on every level, like a symbol. Before: the record had no `msg` from it (a function given as the second argument left the `msg` field of the logged object in place). What to do: nothing.
- When one `Error` object that has its own `toJSON` method is both the `event` and the `msg` of a `fatal` or `error` record, its `message` is now written as `msg`, as for every other `Error`. Before: the result of `toJSON` was written as `msg`. What to do: nothing.
- `getStats()` now holds `''` as `msg` when the `toJSON` of `msg` returns an `Error`, because an object is written for it. Before: the message of that `Error`. What to do: nothing, unless your code matched the old value.
- Boxed values are now recognized by their content and no longer by `Symbol.toStringTag`: `getStats()` holds the written text of a `new String('x')` that has its own tag. Before: `''`. What to do: nothing.

After 1.0.112 / 晚於 1.0.112:
- When a listener of a log event, of `'delete'` or of `writeError` throws, the listeners added after it are now still called. Before: they were skipped. When a listener returns a promise that is rejected (an `async` listener), the rejection is now caught. Before: it became an unhandled rejection, which ends the process by default. The first failure of each logger writes one new line to stderr (see Errors). What to do: nothing, unless your code relied on one listener stopping the others or on the `unhandledRejection` event; handle the error inside the listener instead.
- `getStats()` now holds the text that is written to the log file when `msg` or `event` is a `Date`, a boxed value (`new String('x')`) or an object with a `toJSON` method; before, it was `''`. An `event` of this kind is therefore also compared with `opt.statsIgnoreEvents` and counted under its text in `errorByEvent`. A `msg` of `NaN` or `Infinity`, which pino writes as `null`, now gives `''` instead of `'NaN'` or `'Infinity'`. In `fatal` and `error` records the `toJSON` of `msg` and `event` is now called before the event listeners, and only once also when it throws or returns a BigInt. The log files are unchanged, except for the next item. What to do: nothing, unless your code matched the old values.
- A `msg` that has no JSON form (a symbol, or an object whose `toJSON` returns `undefined`, a function or a symbol) is now written as `"msg":""`, on every level. Before: when it was the second argument of a log method, the whole record was missing from the log file. What to do: nothing.
- The `code`, `syscall` and `path` of a `writeError` that reports a failed log file are now also `null` when they are missing or not strings in a report from an older `formatter.mjs`, or when the details can not be read at the end of the process. Before: `undefined` or the raw value. What to do: compare with `null`, or test for a string.

After 1.0.111 / 晚於 1.0.111:
- A failure that is only known when a log file is closed (the current file, or the previous one after a switch to a new day or hour) is now reported with a `writeError` and a stderr line also when `clear()` or the end of the process follows. Before: it was silent. What to do: nothing; code that counts `writeError` events may see one more.
- Calling `clear()` in a `'delete'` listener during an automatic cleanup now stops that cleanup at once: the remaining old files are kept and no more `'delete'` events are fired. Before: that cleanup went on to the end. A cleanup started with `log.cleanLogs()` still runs to the end. What to do: call `log.cleanLogs()` when the remaining files should be deleted anyway.
- `clear()` called again while the `opt` of the first call is being read (in an accessor property or in `funLog`) now returns the same promise. Before: the inner call returned another promise that never resolved, and the logger was closed twice. What to do: nothing.
- `opt.debug` and `opt.funLog` are now read after all other keys, in `WSyslog()` and in `clear()`, and the other keys are all read before the first check. Before: `debug` and `funLog` were read first. This is only visible to an `opt` with accessor properties. What to do: do not rely on the reading order.
- Write failures that are reported at the end of the process keep their details when their texts do not fit together: the oldest ones are left out and counted in `w-syslog: N earlier formatter errors not shown`. Before: all of them were reported as one failure without details. The `code`, `syscall` and `path` of a `writeError` that comes from the log writer are now `null` when the error holds something other than a string there (system errors always hold strings). What to do: nothing.

After 1.0.110 / 晚於 1.0.110:
- A log method called after `clear()` has resolved no longer makes the process throw (`the worker has exited`): the log is not written, and the first such call is reported once on stderr and with one `writeError` (see Usage). A call made while `clear()` is still pending is reported with the same text instead of `the worker is ending`. What to do: nothing, unless your code relied on the process ending or matched the old text.

After 1.0.108 / 晚於 1.0.108 (these changes come with wsemi 1.9.128):
- On Windows, `WSyslog()` throws `w-syslog: can not create fdLog` when `fdLog` does not exist and a part of its path ends with a dot or a space, or is a reserved device name without an extension (`CON`, `NUL`, `COM1`, ...). Before: the folder was created, but most other programs could not open or delete it. An existing folder with such a name is still used. What to do: change the name.
- The `(code X)` part of the `fdLog` creation error is now shown for every system error name of Node.js, for example `UNKNOWN`, `EOF` and `ENXIO`. Before: these codes were left out. What to do: match the prefix `w-syslog: can not create fdLog` instead of the whole text.

After 1.0.97 / 晚於 1.0.97:
- New stderr line at exit: when the process ends without `clear()` and w-syslog can not confirm that all logs were written, one fixed line is written to stderr (see Incomplete writes). Before, the records were lost with exit code 0 and nothing on stderr. Nothing new is printed when the writes complete.
- `writeError` (and the `w-syslog formatter error` line) now also reports a write failure that is immediately followed by `clear()` or by the end of the process, which used to be silent. At the end of a process the listener is called synchronously during the `'exit'` event.
- The `w-syslog formatter error` line is now written by the main thread to `process.stderr` (same text), no longer by the log worker, so one failure is printed once.
- The first logger adds two `'exit'` listeners to `process` and raises `process.setMaxListeners` by the same two (left alone when it is `0`), so Node's `MaxListenersExceededWarning` appears at the same number of loggers as before.

After 1.0.89 / 晚於 1.0.89. Valid inputs behave as before, apart from the items below:
- File names now always follow the wall clock of `opt.timeZone` (or of the system time zone when it is not given), computed from the instant (with `Intl` for `opt.timeZone`, with the engine's local date fields for the system time zone; no wall-clock string is parsed). Before, when the system time zone had daylight saving time and `opt.timeZone` was another zone, records written while the `opt.timeZone` wall clock was inside the hour the system skips at its spring-forward went to the file one hour later (system `America/New_York`, `timeZone: 'Asia/Taipei'`, Taipei 2026-03-08 02:00 to 02:59 gave `2026-03-08T03.log` instead of `2026-03-08T02.log`). All other times give the same file names as before.
- The `(code X)` part of the `fdLog` creation error is shown only for the system error names on the allow list of wsemi `getDiagBriefErr` (`ENOENT`, `ENOTDIR`, `EACCES`, `EPERM`, `EEXIST`, `EROFS`, `ENOSPC`, ... stay). For a code outside it the message is `(exists and is not a folder)` or has no suffix. This list left out `UNKNOWN`, `EOF` and `ENXIO` up to 1.0.108; they are shown again after 1.0.108 (see above).
- The `message` of a `writeError` that comes from the log writer is now taken with wsemi `getErrorMessage`: unchanged for `Error` objects (including the text of system errors); a thrown value that is not an `Error` is shown as its text or JSON (for example `{"a":1}`) instead of `[object Object]`.
- When the second argument of a log method, or the `msg` field of the logged object, is an `Error` object, the line written to the log file now has `"msg":"<message>"` (the `message` string; `""` when `message` is not a string or reading it throws). Before, pino wrote `"msg":{}` (`JSON.stringify` of an `Error` has no enumerable field), so the error text was missing from the log file while `getStats().recent[].msg` already held it; the two now agree. Every other value is written exactly as before, and so is an `Error` given as the first argument (written under `err`, with its message as `msg`). An `Error` from another realm (for example a `vm` context) is not an `instanceof Error` and is written as before. Code that read this `msg` as an object (`{}`) should read the string instead.

After 1.0.84 / 晚於 1.0.84. Inputs that used to be accepted silently are now rejected or read differently; valid inputs behave as before (compared old against new over a corpus of 58 valid option sets: the output trees, the files left after a cleanup and the `'delete'` events are identical).
- `opt.fdLog` given but not a non-empty string without NUL (a number, an object, `''`, a string containing NUL, ...) now throws (`invalid opt.fdLog: ...`) instead of falling back to `'./_logs'`. `fdLog` is a write and delete target, so a wrong value is no longer redirected to the default folder.
- `opt.timeZone` given but not a valid IANA time zone name (a number, `''`, ...) now throws instead of using the system time zone. A name `Intl.DateTimeFormat` rejects already threw; its message changed from `w-syslog: invalid timeZone[<value>]` to the fixed text above, which does not contain the value.
- `opt.numKeep` given but not a positive integer now throws (`invalid opt.numKeep: must be a positive integer`) instead of falling back to 365 or 365 * 24. This includes `0`, negative numbers, decimals, `'abc'`, and values that used to be accepted by accident: `Infinity` (it meant "never delete"; pass a large integer instead), `'0x10'` and other non-decimal strings, integers beyond the safe range.
- An `opt` that is given but not a plain object (an array, a string, a number, a function, a class instance, a `Map`, a revoked proxy, an object whose prototype is another object) now makes `WSyslog()` throw `invalid opt: must be a readable object`. Pass an object literal or `Object.create(null)`.
- Keys inherited through the prototype chain are no longer read, in `WSyslog()` and in `log.clear()`.
- `log.clear(opt)`: `opt.timeLimit` that is `Infinity`, `'0x10'`, or larger than 2147483647 used to reach `setTimeout` (a delay beyond 2147483647 ms becomes 1 ms, so the worker was terminated at once); it now counts as not given and the default 60000 is used. A `timeLimit` that is 0, a negative number or a decimal already used the default.
- `opt.interval` given but not `'day'` or `'hr'` still falls back to `'day'`; with `debug: true` it now also warns.
- The message thrown when `fdLog` can not be created no longer contains the path: it changed from `w-syslog: can not create fdLog[<path>]` to `w-syslog: can not create fdLog (code <system error code>)` (or `(exists and is not a folder)` when the path exists and is not a folder). Code that matched the old text should match the prefix `w-syslog: can not create fdLog` instead.

## Documentation
To view documentation or get support, visit [docs](https://yuda-lyu.github.io/w-syslog/WSyslog.html).