import assert from 'node:assert/strict'
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { assertSnapshotTargets, browserConnectionSettings, protectBrowserToolResponses } from '../browser-connection.mjs'

async function localSettings(context) {
  const directory=await mkdtemp(join(tmpdir(),'dsh-browser-settings-'))
  const file=join(directory,'browser-connection.private.json')
  context.after(async()=>{await rm(file,{force:true});await rmdir(directory)})
  return {
    directory,
    write: value=>writeFile(file,JSON.stringify(value)),
  }
}

test('fresh installations use manual Edge pairing',async context=>{
  const {directory}=await localSettings(context)
  assert.deepEqual(await browserConnectionSettings(directory),{browser:'msedge'})
})

test('Chrome can use a selected profile with manual pairing',async context=>{
  const {directory,write}=await localSettings(context)
  await write({browser:'chrome',profile:' Profile 2 '})
  assert.deepEqual(await browserConnectionSettings(directory),{browser:'chrome',profile:'Profile 2'})
})

test('an existing token and profile retain the Edge default',async context=>{
  const {directory,write}=await localSettings(context)
  await write({profile:'Default',token:'PLAYWRIGHT_MCP_EXTENSION_TOKEN = fixture-bridge-token'})
  assert.deepEqual(await browserConnectionSettings(directory),{browser:'msedge',profile:'Default',token:'fixture-bridge-token'})
})

test('connection settings reject invalid browser, profile and token values',async context=>{
  const {directory,write}=await localSettings(context)
  for(const [configuration,expectation] of [[null,/JSON 对象/],[{browser:'firefox'},/msedge 或 chrome/],[{profile:'../Default'},/配置名称/],[{token:'two words'},/授权码格式/]]){
    await write(configuration)
    await assert.rejects(browserConnectionSettings(directory),expectation)
  }
})

test('bridge text and errors suppress the configured pairing token',async()=>{
  const token='fixture-bridge-token'
  const client=protectBrowserToolResponses({async callTool({fail}){
    if(fail)throw Error(`Connection rejected ${token}`)
    return {content:[{type:'text',text:`Connect result token=${token}`},{type:'text',text:'Page title'}]}
  }},token)
  const value=await client.callTool({})
  assert.equal(value.content[0].text,'Connect result token=[已隐藏连接授权码]')
  assert.equal(value.content[1].text,'Page title')
  await assert.rejects(client.callTool({fail:true}),error=>!error.message.includes(token)&&error.message.includes('已隐藏'))
})

test('target arguments accept live snapshot refs and reject guesswork',()=>{
  assert.doesNotThrow(()=>assertSnapshotTargets({fields:[{target:'f1e42'},{target:'e20'}]}))
  assert.throws(()=>assertSnapshotTargets({target:'#submit'}),/最新页面快照/)
})
