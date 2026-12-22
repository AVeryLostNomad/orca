import { useCallback, useEffect, useRef, useState } from 'react'
import { describeFileExplorerReadError } from './file-explorer/panel/file-explorer-read-error'

/** A quick local read must not flash a loading mark on its folder row. */
const SLOW_DIR_READ_MS = 200

export type FileExplorerDirStatus = { kind: 'loading' } | { kind: 'error'; message: string }

export type FileExplorerDirStatusApi = {
  /** Folders whose last read failed; null for one that has no row to attach to. */
  failedDirs: ReadonlyMap<string, string | null>
  dirStatusVersion: number
  getDirStatus: (relativeDir: string) => FileExplorerDirStatus | null
  setFailures: (failures: ReadonlyMap<string, unknown>) => void
  addFailure: (relativeDir: string, error: unknown) => void
  clearFailures: (relativeDirs: Iterable<string>) => void
  resetDirStatus: () => void
  watchSlowDirs: (relativeDirs: readonly string[], load: Promise<void>) => void
}

/** Per-folder load failures and slow reads, kept out of the listing so they never rebuild the tree. */
export function useFileExplorerDirStatus(): FileExplorerDirStatusApi {
  const [failedDirs] = useState(() => new Map<string, string | null>())
  const slowDirsRef = useRef(new Set<string>())
  const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>())
  const [dirStatusVersion, setDirStatusVersion] = useState(0)
  const bump = useCallback(() => setDirStatusVersion((version) => version + 1), [])

  const clearTimers = useCallback(() => {
    for (const timer of timersRef.current) {
      clearTimeout(timer)
    }
    timersRef.current.clear()
  }, [])
  useEffect(() => clearTimers, [clearTimers])

  const addFailure = useCallback(
    (relativeDir: string, error: unknown) => {
      failedDirs.set(relativeDir, error === null ? null : describeFileExplorerReadError(error))
      bump()
    },
    [bump, failedDirs]
  )

  const setFailures = useCallback(
    (failures: ReadonlyMap<string, unknown>) => {
      if (failures.size === 0 && failedDirs.size === 0) {
        return
      }
      failedDirs.clear()
      for (const [dir, error] of failures) {
        failedDirs.set(dir, describeFileExplorerReadError(error))
      }
      bump()
    },
    [bump, failedDirs]
  )

  const clearFailures = useCallback(
    (relativeDirs: Iterable<string>) => {
      let changed = false
      for (const dir of relativeDirs) {
        changed = failedDirs.delete(dir) || changed
      }
      if (changed) {
        bump()
      }
    },
    [bump, failedDirs]
  )

  const resetDirStatus = useCallback(() => {
    clearTimers()
    failedDirs.clear()
    slowDirsRef.current.clear()
    bump()
  }, [bump, clearTimers, failedDirs])

  const watchSlowDirs = useCallback(
    (relativeDirs: readonly string[], load: Promise<void>) => {
      const timer = setTimeout(() => {
        timersRef.current.delete(timer)
        for (const dir of relativeDirs) {
          slowDirsRef.current.add(dir)
        }
        bump()
      }, SLOW_DIR_READ_MS)
      timersRef.current.add(timer)
      void load.then(() => {
        clearTimeout(timer)
        timersRef.current.delete(timer)
        let changed = false
        for (const dir of relativeDirs) {
          changed = slowDirsRef.current.delete(dir) || changed
        }
        if (changed) {
          bump()
        }
      })
    },
    [bump]
  )

  const getDirStatus = useCallback(
    (relativeDir: string): FileExplorerDirStatus | null => {
      if (slowDirsRef.current.has(relativeDir)) {
        return { kind: 'loading' }
      }
      const message = failedDirs.get(relativeDir)
      return message == null ? null : { kind: 'error', message }
    },
    [failedDirs]
  )

  return {
    failedDirs,
    dirStatusVersion,
    getDirStatus,
    setFailures,
    addFailure,
    clearFailures,
    resetDirStatus,
    watchSlowDirs
  }
}
