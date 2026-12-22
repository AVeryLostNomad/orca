import { join } from 'node:path'

// Why: PATH tar on Windows can be Git for Windows' GNU tar, which parses
// C:\... as a remote host; System32 bsdtar handles drive-letter paths.
export function tarExecutable(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): string {
  return platform === 'win32' ? join(env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar'
}
