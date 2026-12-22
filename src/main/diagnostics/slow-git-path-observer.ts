/** Lets worker-reachable git code report slow PATH folders without importing the tracer into worker bundles. */
export type SlowGitPathSearch = {
  binary: string
  searchedDirectoryCount: number
  slowDirectories: readonly { directory: string; elapsedMs: number }[]
}

let observer: ((search: SlowGitPathSearch) => void) | null = null

export function setSlowGitPathObserver(next: ((search: SlowGitPathSearch) => void) | null): void {
  observer = next
}

export function reportSlowGitPath(search: SlowGitPathSearch): void {
  try {
    observer?.(search)
  } catch {
    // Diagnostics must never fail git resolution.
  }
}
