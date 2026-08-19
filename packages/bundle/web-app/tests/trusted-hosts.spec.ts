/** Single-sample LAN-trust resolution for the /api browser-trust fence (`resolveLanTrust`). */

import { describe, expect, it, vi } from 'vitest'
import { resolveLanTrust } from '../src/index.ts'

vi.mock('node:os', () => ({
  networkInterfaces: () => ({
    lo0: [
      { family: 'IPv4', internal: true, address: '127.0.0.1' },
    ],
    en0: [
      { family: 'IPv6', internal: false, address: 'fe80::1' },
      { family: 'IPv4', internal: false, address: '192.168.1.5' },
    ],
    en1: [
      { family: 'IPv4', internal: false, address: '10.0.0.7' },
    ],
    utun0: undefined,
  }),
}))

describe('resolveLanTrust', () => {
  it('samples non-internal IPv4 addresses once for an all-interfaces bind: trust and display share them', () => {
    const { lanAddresses, trustedHosts } = resolveLanTrust('0.0.0.0', ['harness.internal:3080'])
    expect(lanAddresses).toEqual(['192.168.1.5', '10.0.0.7'])
    expect(trustedHosts).toEqual(['192.168.1.5', '10.0.0.7', 'harness.internal:3080'])
  })

  it('derives nothing for a loopback bind — extras alone stand, no LAN URL to print', () => {
    expect(resolveLanTrust('127.0.0.1', [])).toEqual({ lanAddresses: [], trustedHosts: [] })
    expect(resolveLanTrust('127.0.0.1', ['lab.internal']))
      .toEqual({ lanAddresses: [], trustedHosts: ['lab.internal'] })
  })

  it('treats every loopback literal as loopback, not as an interface worth trusting', () => {
    expect(resolveLanTrust('127.0.0.53', [])).toEqual({ lanAddresses: [], trustedHosts: [] })
    expect(resolveLanTrust('::1', [])).toEqual({ lanAddresses: [], trustedHosts: [] })
  })

  it('trusts exactly the bound address for a one-interface bind, never the rest of the machine', () => {
    const { lanAddresses, trustedHosts } = resolveLanTrust('100.81.38.64', ['my-host.tailnet.ts.net'])
    expect(lanAddresses).toEqual(['100.81.38.64'])
    expect(trustedHosts).toEqual(['100.81.38.64', 'my-host.tailnet.ts.net'])
    // The mocked interfaces carry 192.168.1.5 and 10.0.0.7; a tailnet bind reaches neither.
    expect(trustedHosts).not.toContain('192.168.1.5')
  })

  it('brackets an IPv6 bind, the spelling both a URL and the /api fence read', () => {
    expect(resolveLanTrust('fd7a:115c:a1e0::1', [])).toEqual({
      lanAddresses: ['[fd7a:115c:a1e0::1]'],
      trustedHosts: ['[fd7a:115c:a1e0::1]'],
    })
  })
})
