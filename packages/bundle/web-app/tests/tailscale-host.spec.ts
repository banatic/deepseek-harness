/** Tailscale bind-address resolution behind `--host tailscale` (`tailscaleBindAddress`). */

import type { NetworkInterfaceInfo } from 'node:os'
import { describe, expect, it } from 'vitest'
import { tailscaleBindAddress } from '../src/startup.ts'

/** Shape one interface entry the way `os.networkInterfaces()` reports it. */
function iface(address: string, family: 'IPv4' | 'IPv6', internal = false): NetworkInterfaceInfo {
  const shared = { address, internal, netmask: '', mac: '00:00:00:00:00:00', cidr: null }
  return family === 'IPv6' ? { ...shared, family, scopeid: 0 } : { ...shared, family }
}

describe('tailscaleBindAddress', () => {
  it('picks the tailnet address out of a machine that also holds LAN and virtual ones', () => {
    expect(tailscaleBindAddress({
      Tailscale: [iface('100.81.38.64', 'IPv4')],
      Ethernet: [iface('192.168.0.162', 'IPv4')],
      'vEthernet (Default Switch)': [iface('172.20.192.1', 'IPv4')],
      Loopback: [iface('127.0.0.1', 'IPv4', true)],
    })).toBe('100.81.38.64')
  })

  it('prefers IPv4 — the address `tailscale ip` prints and a person recognizes', () => {
    expect(tailscaleBindAddress({
      Tailscale: [iface('fd7a:115c:a1e0:ab12::1', 'IPv6'), iface('100.100.1.2', 'IPv4')],
    })).toBe('100.100.1.2')
  })

  it('accepts the IPv6 ULA prefix when the tailnet runs v6-only', () => {
    expect(tailscaleBindAddress({
      Tailscale: [iface('fd7a:115c:a1e0:ab12::1', 'IPv6')],
      Ethernet: [iface('fe80::1', 'IPv6')],
    })).toBe('fd7a:115c:a1e0:ab12::1')
  })

  it('holds the CGNAT block edges: 100.64 and 100.127 are in, their neighbours are not', () => {
    expect(tailscaleBindAddress({ t: [iface('100.64.0.0', 'IPv4')] })).toBe('100.64.0.0')
    expect(tailscaleBindAddress({ t: [iface('100.127.255.255', 'IPv4')] })).toBe('100.127.255.255')
    expect(tailscaleBindAddress({ t: [iface('100.63.255.255', 'IPv4')] })).toBeUndefined()
    expect(tailscaleBindAddress({ t: [iface('100.128.0.0', 'IPv4')] })).toBeUndefined()
  })

  it('ignores an internal interface: a bind target must be a real network face', () => {
    expect(tailscaleBindAddress({ t: [iface('100.81.38.64', 'IPv4', true)] })).toBeUndefined()
  })

  it('reports nothing when Tailscale is not up, so the flag can fail with a reason', () => {
    expect(tailscaleBindAddress({
      Ethernet: [iface('192.168.0.162', 'IPv4')],
      Loopback: [iface('127.0.0.1', 'IPv4', true)],
      Disconnected: undefined,
    })).toBeUndefined()
  })
})
