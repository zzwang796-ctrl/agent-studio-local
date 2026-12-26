import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
const base=fileURLToPath(new URL('.',import.meta.url))
const url='http://127.0.0.1:3217'
async function status(){
  try{
    const r=await fetch(url+'/health',{signal:AbortSignal.timeout(1200),redirect:'error'})
    return r.ok&&(await r.json()).app==='AgentStudio'?'ready':'busy'
  }catch(e){return e.cause?.code==='ECONNREFUSED'?'off':'busy'}
}
let s=await status()
if(s==='off'){
  const proc=spawn(process.execPath,[join(base,'server.mjs')],{
    cwd:base,windowsHide:true,detached:true,stdio:'ignore'
  })
  proc.unref()
  for(let i=0;i<24;i++){
    await delay(250)
    s=await status()
    if(s==='ready')break
  }
}
if(s==='ready')console.log('Agent Studio is ready at '+url)
else {
  console.error('Unable to start the local service. Please check port 3217 and local folder permissions.')
  process.exitCode=1
}

