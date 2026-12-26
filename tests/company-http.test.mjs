import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setImmediate as next} from 'node:timers/promises'
import {listen} from '../server.mjs'

test('HTTP 完整演练，私聊正文和附带文件不进公共状态，确认执行前不会发起子任务',async ctx=>{
  const dir=mkdtempSync(join(tmpdir(),'agents-http-'))
  const a=await listen({port:0,dir})
  ctx.after(()=>{a.close();rmSync(dir,{recursive:true,force:true})})
  const url=a.url
  const token=(await(await fetch(url)).text()).match(/name="studio" content="([\w-]+)"/)[1]
  const headers={'x-studio-session':token,'content-type':'application/json'}
  const action=async (b,status=200)=>{
    const r=await fetch(url+'/action',{method:'POST',headers,body:JSON.stringify(b)})
    const j=await r.json()
    assert.equal(r.status,status,j.error)
    return j
  }
  const s=a.studio,opts={provider:'gemini',demo:true}
  let calls=0
  s.generate=async({demo})=>{calls++;await next();return {text:demo}}
  await action({type:'direct',...opts,text:'真实模式无授权',demo:false},400)
  await action({type:'direct',...opts,text:'独立测试内容'})
  const result=await action({type:'thread',...opts})
  assert.deepEqual(result.messages.map(m=>m.from),['me','gemini'])
  const {draftId,state}=await action({type:'draft',...opts,goal:'新建网页',contextHead:result.messages.at(-1).id,files:[{path:'about.md',content:'附件正文'}]})
  assert.doesNotMatch(JSON.stringify(state),/独立测试内容|附件正文/)
  const {draft}=await action({type:'proposal',draftId})
  assert.equal(draft.status,'ready')
  assert.doesNotMatch(JSON.stringify(draft),/独立测试内容/)
  assert.equal(draft.files['about.md'],'附件正文')
  const {projectId,state:created}=await action({type:'establish',draftId})
  assert.equal(calls,2)
  assert.equal(created.jobs.length,0)
  assert.doesNotMatch(JSON.stringify(created),/独立测试内容|附件正文/)
  const b={projectId,mode:'auto',concurrency:2}
  const {stamp,max}=await action({type:'dispatchPreview',...b})
  await action({type:'dispatch',...b,stamp,limit:max})
  for(let i=0;i<40&&s.busy;i++)await next()
  assert.equal(calls,8)
  const p=s.project(projectId)
  assert.ok(p.tasks.every(t=>t.status==='review'))
  const {after}=await action({type:'revision',projectId,id:p.tasks[2].head})
  assert.ok(after['index.html'])
  assert.equal(after['about.md'],'附件正文')
  await action({type:'revision',projectId:'demo',id:p.tasks[2].head},404)
  await action({type:'accept',projectId,taskId:p.tasks[2].id})
  assert.equal(s.project(projectId).tasks[2].status,'done')
})

