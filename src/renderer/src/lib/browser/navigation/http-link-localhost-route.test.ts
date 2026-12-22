import { describe, expect, it } from 'vitest'
import { isRemoteLoopbackHttpLink } from './http-link-localhost-route'

const sshHost = { kind: 'ssh', connectionId: 'conn-1' } as const

describe('isRemoteLoopbackHttpLink', () => {
  it.each([
    'http://localhost:5173/',
    'http://app.localhost:5173/',
    'http://127.0.0.1:3000/',
    'http://127.255.255.255/',
    'http://[::1]:5173/',
    'http://0.0.0.0:5173/'
  ])('keeps %s on the host it names', (url) => {
    expect(isRemoteLoopbackHttpLink(url, sshHost)).toBe(true)
  })

  it.each(['https://example.com/', 'http://127.example/', 'file:///tmp/index.html'])(
    'leaves %s to the link preference',
    (url) => {
      expect(isRemoteLoopbackHttpLink(url, sshHost)).toBe(false)
    }
  )

  it("leaves this computer's own loopback to the link preference", () => {
    expect(isRemoteLoopbackHttpLink('http://localhost:5173/', { kind: 'local' })).toBe(false)
  })
})
