/** Runs operations on one session's history in call order; other sessions are not held up. */
export async function runWithHistorySpawnLock<T>(
  locks: Map<string, Promise<void>>,
  sessionId: string,
  operation: () => Promise<T>
): Promise<T> {
  const previous = locks.get(sessionId) ?? Promise.resolve()
  const { promise: current, resolve: release } = Promise.withResolvers<void>()
  const tail = previous.then(
    () => current,
    () => current
  )
  locks.set(sessionId, tail)
  await previous.catch(() => {})
  try {
    return await operation()
  } finally {
    release()
    if (locks.get(sessionId) === tail) {
      locks.delete(sessionId)
    }
  }
}
