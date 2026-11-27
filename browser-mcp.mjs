import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { closeOwnedTabs } from './browser-owned-tabs.mjs'

const [cli, sdkStdio, outputDir] = process.argv.slice(2)
const require = createRequire(cli)
const { createConnection } = require('@playwright/mcp')
const { StdioServerTransport } = require(sdkStdio)
const server = await createConnection({
  extension: true,
  browser: { initPage: [fileURLToPath(new URL('./browser-owned-tabs.mjs', import.meta.url))] },
  outputDir,
  codegen: 'none',
  imageResponses: 'omit',
  timeouts: { navigation: 30000, action: 8000 },
})

// Private request over the plugin's existing stdio connection. There is no
// additional tool, arbitrary script argument, or network listener.
server.fallbackRequestHandler = async request => {
  if (request.method !== 'dsh/browser/cleanup') throw Error('Unknown browser request')
  return closeOwnedTabs()
}
const transport = new StdioServerTransport()
process.stdin.once('end', async () => {
  // The proxy can keep an open WebSocket after stdio ends. This process belongs
  // to one connection; exiting disconnects the proxy, not the user's browser.
  const timeout = setTimeout(() => process.exit(0), 1500)
  timeout.unref()
  await closeOwnedTabs()
  await server.close()
  process.exit(0)
})
await server.connect(transport)
