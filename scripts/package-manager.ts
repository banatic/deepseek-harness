/** Pair the invoking package manager with arguments so every host can spawn it without a shell. */

import { extname } from 'node:path'

/** A shell-free command and argument pair. */
export interface PackageManagerInvocation {
  /** Executable to spawn. */
  command: string
  /** Arguments passed to {@link PackageManagerInvocation.command}. */
  args: string[]
}

const JAVASCRIPT_ENTRYPOINTS = new Set(['.js', '.cjs', '.mjs'])

/** Pair one package manager entrypoint with its arguments. */
export function packageManagerInvocationFor(
  entrypoint: string,
  args: readonly string[],
): PackageManagerInvocation {
  // pnpm ships either a JavaScript entrypoint or a native executable; only the former can be loaded by Node.
  return JAVASCRIPT_ENTRYPOINTS.has(extname(entrypoint).toLowerCase())
    ? { command: process.execPath, args: [entrypoint, ...args] }
    : { command: entrypoint, args: [...args] }
}

/** Pair the package manager named by `npm_execpath` with its arguments. */
export function packageManagerInvocation(
  args: readonly string[],
  context: string,
): PackageManagerInvocation {
  const entrypoint = process.env.npm_execpath
  if (entrypoint === undefined || entrypoint === '') {
    throw new Error(`${context}: npm_execpath is unavailable; invoke the runner through a pnpm package script.`)
  }
  return packageManagerInvocationFor(entrypoint, args)
}
