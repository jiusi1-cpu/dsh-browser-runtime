import assert from 'node:assert/strict'
import { mkdtemp, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { browserToolCatalog } from '../browser-control.mjs'

test('the packaged MCP bridge exposes the approved browser actions', {timeout:20000}, async context=>{
  const dataRoot=await mkdtemp(join(tmpdir(),'dsh-browser-catalog-'))
  context.after(()=>rmdir(dataRoot))
  const catalog=await browserToolCatalog({dataRoot})
  const expected=['browser_navigate','browser_navigate_back','browser_snapshot','browser_find','browser_click','browser_type','browser_fill_form','browser_press_key','browser_select_option','browser_hover','browser_drag','browser_tabs','browser_close','browser_wait_for','browser_handle_dialog']
  assert.deepEqual(catalog.map(tool=>tool.name).sort(),expected.sort())
  const snapshot=catalog.find(tool=>tool.name==='browser_snapshot')
  assert(!Object.hasOwn(snapshot.inputSchema.properties,'filename'))
  assert(!catalog.some(tool=>/evaluate|run_code/.test(tool.name)))
})
