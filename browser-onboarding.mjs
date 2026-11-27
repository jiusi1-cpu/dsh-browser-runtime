import { BrowserSetupError } from './browser-connection.mjs'
import { bounded } from './browser-scheduling.mjs'

const storeUrl = 'https://chromewebstore.google.com/detail/playwright-extension/mmlmfjhmonkocbjadbfplnigmagldckm'
const demoUrl = 'https://example.com/'
const demoTab = /^- \d+:(?: \(current\))? \[Example Domain\]\(https:\/\/example\.com\/?\)$/m
export const firstBrowserActionMs = 60000

function browserName(browser) {
  if (browser === 'msedge') return 'Edge'
  if (browser === 'chrome') return 'Chrome'
  return 'Edge 或 Chrome'
}

export const approvalHint = '请切到浏览器里的 Connect to Playwright 页面，选中要授权的标签页，点 Allow 后重试。'

export function browserSetupHint(message, browser) {
  const label = browserName(browser)
  if (/Playwright Extension not found|Playwright extension is not installed/i.test(message)) {
    return `当前 ${label} 的资料里没有找到 Playwright Extension。请在要使用的浏览器里打开官方商店安装，并确认扩展已启用。\n${storeUrl}`
  }
  if (/executable (?:not found|doesn't exist)|not installed at a standard location/i.test(message)) {
    return `无法启动 ${label}。请打开已安装扩展的 Edge 或 Chrome，再试一次。`
  }
  if (/Playwright extension did not connect|Invalid token provided/i.test(message)) {
    return `扩展连接未完成。${approvalHint} 使用自动授权码时，请到扩展的 Manage clients 检查授权码和浏览器资料是否对应。`
  }
  return undefined
}

// The direct command checks only the tab list. Keep tab titles, addresses, and
// raw bridge errors out of the command result stored by the host.
export async function checkBrowserConnection(open, signal, timeoutMs = firstBrowserActionMs) {
  let client, browser, deadline
  try {
    signal?.throwIfAborted()
    const connection = await open()
    client = connection.client
    browser = connection.browser
    signal?.throwIfAborted()
    deadline = AbortSignal.timeout(timeoutMs)
    const actionSignal = signal ? AbortSignal.any([signal, deadline]) : deadline
    const result = await bounded(client.callTool({ name: 'browser_tabs', arguments: { action: 'list' } },
      undefined, { signal: actionSignal, timeout: timeoutMs }), timeoutMs, actionSignal)
    const text = (result.content ?? []).filter(item => item.type === 'text').map(item => item.text).join('\n')
    const label = browserName(browser)
    if (result.isError) {
      return { kind: 'error', text: browserSetupHint(text, browser) ?? `暂时无法读取 ${label} 的标签页。请打开一个普通网页，关闭旧的连接确认页，再运行 /browser-check。` }
    }
    const next = demoTab.test(text)
      ? '已读取演练页 Example Domain。现在可以在会话里请「浏览器操作」读网页、点击或填写表单。'
      : `已读取授权的标签页。要完成演练，请在 ${label} 打开 ${demoUrl}，重新运行 /browser-check 后选中 Example Domain。`
    return { kind: 'success', text: `连接检查通过，已连上 ${label}。${next}` }
  } catch (error) {
    if (signal?.aborted) return { kind: 'error', text: '已取消浏览器连接检查。' }
    if (error instanceof BrowserSetupError) return { kind: 'error', text: error.message }
    if (error.name === 'TimeoutError' || deadline?.aborted) return { kind: 'error', text: `等待标签页授权超时。${approvalHint}` }
    return { kind: 'error', text: '浏览器检查未能开始。请在插件页确认「浏览器操作」已启用，然后重新运行 /browser-check。' }
  } finally {
    if (client) await bounded(client.close(), 2000).catch(() => {})
  }
}
