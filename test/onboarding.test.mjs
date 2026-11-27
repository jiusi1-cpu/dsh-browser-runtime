import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { BrowserPool } from '../browser-control.mjs'
import { withBrowserFeedback } from '../browser-feedback.mjs'
import { checkBrowserConnection } from '../browser-onboarding.mjs'

const textResult = (text, isError = false) => ({ isError, content: [{ type: 'text', text }] })

test('the native client reports the check result beside the composer in an empty chat', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  const notices = []
  let onExecuted
  const scope = { get: () => ({ input: { for: () => ({ notify: (...args) => notices.push(args) }) } }) }
  runInNewContext(source, { window: { __ModuleLoader__: { load(bundle) {
    assert.equal(bundle.id, '@local/dsh-browser-runtime')
    bundle.factory().apply({
      on(event, listener) { assert.equal(event, 'command/executed'); onExecuted = listener },
      get: () => ({ scope: id => id === 'active' ? scope : undefined }),
    })
  } } } })
  onExecuted('active', 'browser-check', { kind: 'success', text: 'connected' })
  onExecuted('active', 'browser-check', { kind: 'error', text: 'install the extension' })
  onExecuted('closed', 'browser-check', { kind: 'success', text: 'closed session' })
  onExecuted('active', 'other-command', { kind: 'success', text: 'ignore' })
  assert.deepEqual(notices, [['info', 'connected'], ['error', 'install the extension']])
})

test('the direct check reads the selected demo tab and closes the bridge', async () => {
  const requests = []
  let disconnected = false
  const result = await checkBrowserConnection(async () => ({
    browser: 'chrome',
    client: {
      async callTool(request) {
        requests.push(request)
        return textResult('- 0: (current) [Example Domain](https://example.com/)\n- 1: [Private tab](https://private.invalid/)')
      },
      async close() { disconnected = true },
    },
  }))
  assert.deepEqual(requests, [{ name: 'browser_tabs', arguments: { action: 'list' } }])
  assert.equal(disconnected, true)
  assert.equal(result.kind, 'success')
  assert.match(result.text, /Chrome.*已读取演练页 Example Domain/)
  assert.doesNotMatch(result.text, /Private tab|private\.invalid/)
})

test('a different selected tab gives a useful next step without echoing its title', async () => {
  const result = await checkBrowserConnection(async () => ({
    browser: 'msedge',
    client: {
      async callTool() { return textResult('- 0: (current) [Private tab](https://private.invalid/)') },
      async close() {},
    },
  }))
  assert.equal(result.kind, 'success')
  assert.match(result.text, /Edge.*重新运行 \/browser-check 后选中 Example Domain/)
  assert.doesNotMatch(result.text, /Private tab|private\.invalid/)
})

test('missing-extension errors guide the user to the store and omit local paths', async () => {
  const result = await checkBrowserConnection(async () => ({
    browser: 'msedge',
    client: {
      async callTool() { return textResult('Playwright Extension not found in C:\\Private Profile', true) },
      async close() {},
    },
  }))
  assert.equal(result.kind, 'error')
  assert.match(result.text, /Edge.*没有找到 Playwright Extension/)
  assert.match(result.text, /https:\/\/chromewebstore\.google\.com/)
  assert.doesNotMatch(result.text, /Private Profile/)
})

test('the check gives approval steps and closes a timed-out bridge', async () => {
  let disconnected = false
  const result = await checkBrowserConnection(async () => ({
    browser: 'chrome',
    client: {
      callTool() { return new Promise(() => {}) },
      async close() { disconnected = true },
    },
  }), undefined, 10)
  assert.equal(result.kind, 'error')
  assert.match(result.text, /授权超时.*Connect to Playwright.*Allow/)
  assert.equal(disconnected, true)
})

test('the real first action precedes decorative calls and an initial error does not reconnect', async () => {
  for (const failed of [false, true]) {
    const actions = []
    const client = withBrowserFeedback({
      async callTool({ name }) {
        actions.push(name)
        return textResult(name, failed && name === 'browser_click')
      },
    })
    const result = await client.callTool({ name: 'browser_click', arguments: { target: 'e1' } })
    assert.equal(result.isError, failed)
    assert.deepEqual(actions, failed ? ['browser_click'] : ['browser_click', 'browser_evaluate'])
  }
})

test('the initial action allows more time for browser consent than later actions', async context => {
  const budgets = []
  const pool = new BrowserPool(async () => ({
    async callTool(_request, _schema, options) {
      budgets.push(options.timeout)
      return textResult('OK')
    },
    async close() {},
  }))
  context.after(() => pool.dispose())
  await pool.call('fixture', process.cwd(), 'browser_tabs', { action: 'list' })
  await pool.call('fixture', process.cwd(), 'browser_snapshot', {})
  assert.deepEqual(budgets, [60000, 45000])
})
