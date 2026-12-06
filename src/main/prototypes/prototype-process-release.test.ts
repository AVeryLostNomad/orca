import { describe, expect, it } from 'vitest'
import { findProcessRootsUsingPath } from './prototype-process-release'

const dir = 'C:\\Users\\me\\orca\\prototypes\\prototype-1'

function row(pid: number, ppid: number, name: string, command: string) {
  return { pid, ppid, name, command }
}

describe('findProcessRootsUsingPath', () => {
  it('returns the tree roots of processes running from inside the folder', () => {
    const rows = [
      row(10, 1, 'cmd.exe', 'C:\\Windows\\system32\\cmd.exe /d /s /c vite'),
      row(11, 10, 'node.exe', `"node" "${dir}\\node_modules\\.bin\\..\\vite\\bin\\vite.js"`),
      row(12, 11, 'esbuild.exe', `${dir}\\node_modules\\@esbuild\\win32-x64\\esbuild.exe --ping`)
    ]
    expect(findProcessRootsUsingPath(rows, dir, 999).map((r) => r.pid)).toEqual([11])
  })

  it('matches case-insensitively and with forward slashes', () => {
    const rows = [row(20, 1, 'node.exe', 'node c:/users/ME/orca/prototypes/prototype-1/server.js')]
    expect(findProcessRootsUsingPath(rows, dir, 999).map((r) => r.pid)).toEqual([20])
  })

  it('ignores sibling folders sharing a prefix and the current process', () => {
    const rows = [
      row(30, 1, 'node.exe', `node ${dir}0\\server.js`),
      row(31, 1, 'node.exe', `node ${dir}-old\\server.js`),
      row(999, 1, 'orca.exe', `orca.exe ${dir}`)
    ]
    expect(findProcessRootsUsingPath(rows, dir, 999)).toEqual([])
  })
})
