import fs from 'fs'
import { isMainThread, parentPort, workerData } from 'worker_threads'


//子程序之故障注入(以env NODE_OPTIONS=--import=<本檔之file URL>載入, 主緒不動作, 只作用於thread-stream之worker), 由env.WSL_TEST_FAULT選擇:
//'slow-write': 內層檔案寫入延後60秒(worker仍回應), 使相依之end()等滿10秒放棄(資料遺失);
//'slow-start': worker載入即阻塞15秒(尚未讀取任何資料), 使主緒flushSync等滿10秒拋錯;
//'block-on-message': 收到主緒{ code: 'TEST-BLOCK' }後回報事件testBlocked並無窮迴圈(可被terminate中斷), 供確定性引發transport之'error'


let inThreadStream = !isMainThread && !!(workerData && workerData.workerData && workerData.workerData.$context && workerData.workerData.$context.threadStreamVersion)
let fault = process.env.WSL_TEST_FAULT


if (inThreadStream && fault === 'slow-write') {
    let write = fs.WriteStream.prototype._write
    fs.WriteStream.prototype._write = function(...args) {
        setTimeout(() => write.apply(this, args), 60000)
    }
}


if (inThreadStream && fault === 'slow-start') {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15000)
}


if (inThreadStream && fault === 'block-on-message') {
    parentPort.on('message', (m) => {
        if (m && m.code === 'TEST-BLOCK') {
            parentPort.postMessage({ code: 'EVENT', name: 'testBlocked', args: [] })
            for (;;) {
                //無窮迴圈, 由主緒之terminate中斷
            }
        }
    })
}
