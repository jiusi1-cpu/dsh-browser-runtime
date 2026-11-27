import {mountHotPlugin} from './hot-runtime.mjs'
export const name='workbench-browser-hot-entry'
export async function apply(ctx,config){await mountHotPlugin(ctx,import.meta.url,'implementation.mjs',config)}
// Compatibility for consumers of the standalone browser bridge.
export {BrowserPool,browserToolCatalog} from './browser-control.mjs'
