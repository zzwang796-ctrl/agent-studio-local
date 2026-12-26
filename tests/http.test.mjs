import {listen} from '../server.mjs'
import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
test('隔离实例：本机校验、跨站阻断、SSE、演练和实际工作区',async ctx=>{
  const dir=mkdtempSync(join(tmpdir(),'as-api-'))
  const app=await listen({port:0,dir})
  ctx.after(()=>{app.close();rmSync(dir,{force:true,recursive:true})})
  const url=app.url
  const html=await (await fetch(url)).text()
  const token=html.match(/name="studio" content="([\w-]+)"/)[1]
  const headers={'x-studio-session':token,'content-type':'application/json'}
  const post=body=>fetch(url+'/action',{method:'POST',headers,body:JSON.stringify(body)})
  const get=async()=>await(await fetch(url+'/state',{headers})).json()
  assert.equal((await fetch(url+'/state')).status,403)
  assert.equal((await fetch(url+'/state',{headers:{...headers,origin:'https://invalid.test'}})).status,403)
  assert.equal((await fetch(url+'/local/studio.sqlite',{headers})).status,404)
  assert.ok(!(await (await fetch(url+'/app.js')).text()).includes('__SESSION__'))
  const first=await get()
  const demo=first.projects.find(p=>p.demo)
  assert.equal(first.projects.length,1)
  const stream=await fetch(url+'/events')
  const reader=stream.body.getReader()
  const event=async()=>new TextDecoder().decode((await reader.read()).value)
  assert.match(await event(),/data: 1/)
  const args={projectId:demo.id,taskId:demo.tasks[0].id,auto:true}
  const preview=await(await post({...args,type:'preview'})).json()
  assert.equal(preview.demo,true)
  assert.equal((await post({...args,type:'run',stamp:preview.stamp})).status,200)
  assert.match(await event(),/data: 2/)
  const job=app.studio.jobs.get(args.taskId)
  await job.finished
  const real=(await(await post({type:'newProject',name:'原有团队',prefix:'OLD'})).json()).state.projects[1]
  const last=await get()
  assert.equal(last.projects[0].tasks[0].status,'review')
  const head=last.projects[0].tasks[0].head
  assert.equal(last.projects[0].tasks[0].versions,3)
  assert.equal((await post({type:'revision',projectId:real.id,id:head})).status,404)
  assert.equal((await post({type:'export',projectId:real.id,id:head})).status,400)
  const result=await(await post({type:'revision',projectId:demo.id,id:head})).json()
  assert.equal(result.diffs['styles/orbit.css'].filter(row=>row.kind==='add').length,2)
  const {path}=await(await post({type:'export',projectId:demo.id,id:head})).json()
  assert.equal(readFileSync(join(path,'styles','orbit.css'),'utf8'),result.after['styles/orbit.css'])
  assert.equal((await fetch(url+'/action',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({type:'revision',projectId:demo.id,id:head})})).status,403)
  assert.equal(last.projects[0].messages.at(-1).to,'me')
  assert.deepEqual(last.projects[1],real)
  assert.equal(last.jobs.length,0)
  assert.equal((await post({type:'key',provider:'codex',key:'bad'})).status,400)
  assert.equal((await post({type:'newProject',name:'独立演示',prefix:'TMP'})).status,200)
  assert.equal((await post({type:'note',projectId:real.id,text:'本地消息'})).status,200)
  assert.equal((await get()).projects.find(p=>p.id===real.id).messages.at(-1).text,'本地消息')
  await reader.cancel()
})

