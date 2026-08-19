/**
 * The web app's command-line provider: it parses the `dsh --profile web` flag
 * family (`--host`, `--port`, `--trusted-host`, `--no-open`) and its `--help`
 * text, then provides the immutable values as {@link WEB_STARTUP_SERVICE}.
 * Ordinary rows inject that service before reading it from lazy config.
 * @module @deepseek-ai/dsh-web-app/startup
 */

import { networkInterfaces } from 'node:os'
import { Command } from 'commander'
import type { Context } from '@deepseek-ai/cordis'
import { parseCmdline } from '@deepseek-ai/dsh-cmdline'

/** Stable Cordis plugin name. */
export const name = 'web-startup'

/** `--host` value naming this machine's Tailscale address instead of writing it out. */
const TAILSCALE_HOST_ALIAS = 'tailscale'

/**
 * Tailscale's address space: the IPv4 CGNAT block `100.64.0.0/10` and the
 * IPv6 ULA prefix `fd7a:115c:a1e0::/48`. The IPv4 block is shared with
 * carrier-grade NAT, so range membership alone never names a tailnet — only an
 * address a local interface actually holds counts, which is the only shape
 * this resolver ever returns.
 */
function inTailscaleRange(address: string, family: string): boolean {
  if (family === 'IPv6') return address.toLowerCase().startsWith('fd7a:115c:a1e0:')
  const octets = address.split('.')
  return octets.length === 4 && octets[0] === '100' && Number(octets[1]) >= 64 && Number(octets[1]) <= 127
}

/**
 * Pick this machine's Tailscale bind address from an interface snapshot.
 * IPv4 wins when both families are present: Tailscale always assigns one, and
 * it is the address a person reads off `tailscale ip`.
 * @param interfaces - `os.networkInterfaces()` output, injectable for tests.
 * @returns the address to bind, or undefined when no interface holds one.
 */
export function tailscaleBindAddress(interfaces: ReturnType<typeof networkInterfaces>): string | undefined {
  const addresses = Object.values(interfaces).flat()
    .filter(iface => iface !== undefined && !iface.internal && inTailscaleRange(iface.address, iface.family))
  return (addresses.find(iface => iface?.family === 'IPv4') ?? addresses[0])?.address
}

/** Services required before the flags can be resolved. */
export const inject = ['cmdlineArgs']

/** Service provided by this ordinary plugin and injected by flag-configured rows. */
export const WEB_STARTUP_SERVICE = 'webStartup'

/** What the web rows read from {@link WEB_STARTUP_SERVICE}. */
export interface WebStartupValues {
  /** Whether this invocation opens the default browser after startup. */
  openBrowser: boolean
  /** `--host`, absent when the invocation did not name one. */
  host?: string
  /** `--port`, absent when the invocation did not name one. */
  port?: number
  /** Explicit `--trusted-host` authorities, in argument order. */
  trustedHosts: string[]
}

/** The web flag family, as commander parsed it. */
interface WebOptions {
  host?: string
  open: boolean
  port?: string
  trustedHost?: string[]
}

/**
 * This app's command: its flags, its description, and its help text.
 * @returns a fresh program, so one process can parse more than once (tests).
 */
function webCommand(): Command {
  return new Command()
    .name('dsh --profile web')
    .description('Serve the DeepSeek Harness browser UI.')
    .helpOption('-h, --help', 'show this help')
    .option('--host <host>', `bind host: an IP literal, "${TAILSCALE_HOST_ALIAS}" for this machine's Tailscale address, or 127.0.0.1 for this machine alone (default: the Tailscale address when Tailscale is up, else 127.0.0.1)`)
    .option('--no-open', 'do not open the Web UI in the default browser')
    .option('--port <port>', 'listen port; pass 0 to let the OS pick a free one')
    .option('--trusted-host <authority...>', 'extra authority the /api browser-trust fence accepts (host or host:port; repeatable)')
    .addHelpText('after', `
Examples:
  dsh --profile web                          serve on the composed host and port
  dsh --profile web --no-open                serve without opening a browser
  dsh --profile web --port 8080              serve on another port
  dsh --profile web --host 127.0.0.1         serve on this machine alone

With Tailscale up, the server binds this machine's Tailscale address and prints
that URL — the one this machine and every tailnet peer use alike; 127.0.0.1 does
not answer. With Tailscale down it binds 127.0.0.1 instead. No other network
reaches it either way: the socket is on one interface, never on the LAN.

Every device your tailnet ACLs admit does reach it, and reaching this GUI is
shell access — the ACL is the control, not this flag. Tailscale Funnel or serve
published on the same port would put it on the public internet, which is the one
case the tailnet-only bind does not survive. Pass --host 127.0.0.1 to keep the
server on this machine alone.

To reach it by MagicDNS name, name that authority as well:
  dsh --profile web --host tailscale --trusted-host my-host.my-tailnet.ts.net
`)
}

/**
 * Parse and provide the Web invocation as an ordinary Cordis service. The
 * command's action publishes the flags this invocation named; `--host 0.0.0.0`
 * or a non-numeric `--port` is a usage error, so on rejection (and on `--help`)
 * nothing is provided.
 * @param ctx - plugin context carrying the command line.
 */
export function apply(ctx: Context): void {
  const program = webCommand()
  program.action(() => {
    const options = program.opts<WebOptions>()
    if (options.host === '0.0.0.0') {
      program.error('error: --host 0.0.0.0 is intentionally not supported yet for safety: it would expose remote code execution to the network; use 127.0.0.1 instead')
    }
    // Default to the tailnet address, so an unflagged `dsh web` is reachable
    // from the other devices on the tailnet. A one-interface bind is narrower
    // than all-interfaces, not a relaxation of the refusal above: the socket
    // answers on the tailnet and nowhere else — this machine included, which
    // reaches its own tailnet address the same way its peers do. With Tailscale
    // down there is no such address, and the composition's own loopback default
    // stands; only an explicit --host tailscale treats its absence as an error.
    const requested = options.host ?? TAILSCALE_HOST_ALIAS
    const host = requested === TAILSCALE_HOST_ALIAS ? tailscaleBindAddress(networkInterfaces()) : requested
    if (options.host === TAILSCALE_HOST_ALIAS && host === undefined) {
      program.error('error: --host tailscale found no Tailscale address on this machine (looked for 100.64.0.0/10 and fd7a:115c:a1e0::/48); start Tailscale first, or pass the address directly')
    }
    if (options.port !== undefined && !/^\d+$/.test(options.port)) {
      program.error(`error: --port must be a number, got ${JSON.stringify(options.port)}`)
    }
    ctx.provide(WEB_STARTUP_SERVICE, {
      openBrowser: options.open,
      ...host !== undefined && { host },
      ...options.port !== undefined && { port: Number(options.port) },
      trustedHosts: options.trustedHost ?? [],
    } satisfies WebStartupValues)
  })
  parseCmdline(ctx, program)
}
