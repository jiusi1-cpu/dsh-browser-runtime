import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { homedir } from 'node:os'

const require = createRequire(import.meta.url)
/** Resolving these paths never starts a protocol process or touches Edge. */
export function browserRuntimePaths(config = {}) {
  // Materialized file: packages are under profile/node_modules. State belongs
  // to the active Host home, never the directory containing installed code.
  const dataRoot = resolve(String(config.dataRoot ?? resolve(process.env.DSH_HOME || resolve(homedir(), '.dsh'), 'plugin-data/professor-browser')))
  return {
    cli: resolve(dirname(require.resolve('@playwright/mcp/package.json')), 'cli.js'),
    dataRoot,
    outputRoot: resolve(dataRoot, 'output'),
  }
}
