// Only a validated extension token opens a fresh about:blank tab automatically.
// Manual attachments may contain existing user pages and are never claimed here.
export function createOwnedTabs(ownsInitialTab) {
  const observed = new Set()
  const owned = new Set()
  const contexts = new WeakSet()
  let cleanup

  function own(page) {
    if (page.isClosed()) return
    owned.add(page)
    if (cleanup) void page.close().catch(() => {})
  }

  async function observe(page) {
    if (page.isClosed() || observed.has(page)) return
    observed.add(page)
    page.once('close', () => {
      observed.delete(page)
      owned.delete(page)
    })
    const context = page.context()
    if (!contexts.has(context)) {
      contexts.add(context)
      const initialPages = context.pages()
      if (ownsInitialTab && initialPages.length === 1 && initialPages[0] === page && page.url() === 'about:blank')
        own(page)
      // The returned Page is the one actually created by the MCP action. Indexes
      // and URLs can change when the user moves, closes or navigates tabs.
      const newPage = context.newPage.bind(context)
      context.newPage = async (...args) => {
        const created = await newPage(...args)
        own(created)
        return created
      }
    }
    const opener = await page.opener().catch(() => null)
    if (owned.has(opener)) own(page)
  }

  function close() {
    if (!cleanup) cleanup = Promise.resolve().then(async () => {
      const pages = [...owned].filter(page => !page.isClosed())
      const results = await Promise.allSettled(pages.map(page => page.close()))
      await Promise.allSettled([...observed].filter(page => !owned.has(page) && !page.isClosed()).map(page =>
        page.evaluate(() => window.__professorWorkbenchFeedback?.())))
      const failed = results.filter((result, index) => result.status === 'rejected' && !pages[index].isClosed()).length
      return { closed: pages.length - failed, failed }
    })
    return cleanup
  }
  return { observe, close }
}

const tabs = createOwnedTabs(Boolean(process.env.PLAYWRIGHT_MCP_EXTENSION_TOKEN))
export const closeOwnedTabs = tabs.close
export default function initializePage({ page }) {
  return tabs.observe(page)
}
