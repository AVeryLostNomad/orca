import { isMainThread } from 'node:worker_threads'
import {
  canSpawnOnWorkerThread,
  spawnProcessOnWorkerThread,
  type WorkerThreadChildProcess
} from './worker-thread-child-process'
import type { WorkerThreadChildSpec } from './worker-thread-child-process-protocol'

/** Windows process creation can block its calling thread for seconds (#27362); null means spawn inline. */
export function trySpawnOffWindowsMainThread(
  spec: WorkerThreadChildSpec
): WorkerThreadChildProcess | null {
  return process.platform === 'win32' && isMainThread && canSpawnOnWorkerThread()
    ? spawnProcessOnWorkerThread(spec)
    : null
}
