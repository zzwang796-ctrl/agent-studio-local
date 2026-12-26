import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setImmediate as next} from 'node:timers/promises'
import {listen} from '../server.mjs'
import {startTask,startRound,roundScope} from '../src/start.ts'

async function setup(ctx){
  const dir=mkdtempSync(join(tmpdir(),'studio-start-'))
  const app=await listen({port:0,dir,loadCodexModels:async()=>[]})
  ctx.after(()=>{app.close();rmSync(dir,{recursive:true,force:true})})
  const session=(await (await fetch(app.url)).text()).match(/name="studio" content="([\w-]+)"/)[1]
  const headers={'x-studio-session':session,'content-type':'application/json'}
  const get=async()=>await(await fetch(app.url+'/state',{headers})).json()
  const act=async b=>{
    const r=await fetch(app.url+'/action',{method:'POST',headers,body:JSON.stringify(b)})
    const data=await r.json()
    if(!r.ok)throw Error(data.error)
    return data
  }
  const s=app.studio,calls=[]
  s.generate=async({agent,demo})=>{calls.push(agent.id);await next();return {text:demo||'已处理'}}
  return {act,get,s,calls}
}
test('一次点击只执行选定范围，重复点击、旧页面和过期预览不会增加调用',async ctx=>{
  const {act,get,s,calls}=await setup(ctx)
  const {projectId}=await act({type:'newProject',name:'直接运行测试',prefix:'QT',subscription:true})
  const request=b=>act({projectId,...b})
  const {taskId,state}=await request({type:'create',title:'三步交接',steps:[{agent:'lead'},{agent:'designer'},{agent:'reviewer'}]})
  assert.equal(calls.length,0)
  await request({type:'note',taskId,text:'任务已变更'})
  await assert.rejects(startTask(request,state.revision,taskId,false),/更新|变化/)
  assert.equal(calls.length,0)
  const revision=(await get()).revision
  const results=await Promise.allSettled([startTask(request,revision,taskId,false),startTask(request,revision,taskId,false)])
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
  while(s.busy)await next()
  assert.deepEqual(calls,['lead'])
  assert.equal(s.project(projectId).tasks[0].index,1)
  const changed=async body=>{
    const r=await request(body)
    if(body.type==='preview')await request({type:'note',taskId,text:'在预览后补充'})
    return r
  }
  await assert.rejects(startTask(changed,(await get()).revision,taskId,true),/更新|变化/)
  assert.equal(calls.length,1)
  await startTask(request,(await get()).revision,taskId,true)
  while(s.busy)await next()
  assert.deepEqual(calls,['lead','designer','reviewer'])
  assert.equal(s.project(projectId).tasks[0].status,'review')
})
test('公司一键分轮至多两项，使用现有上限，不切换自动推进',async ctx=>{
  const {act,s,calls}=await setup(ctx)
  const {draftId}=await act({type:'draft',demo:true,provider:'codex',goal:'为独立书店设计网页'})
  while(s.busy)await next()
  const {projectId,state}=await act({type:'establish',draftId})
  const p=s.project(projectId)
  const tasks=p.tasks.filter(t=>!t.depends.length).reverse()
  const round=roundScope(tasks)
  assert.equal(round.length,2)
  const before=calls.length
  const request=b=>act({projectId,...b})
  await assert.rejects(startRound(request,state.revision,round.slice(1),true),/变化|更新/)
  assert.equal(calls.length,before)
  const result=await startRound(request,state.revision,round,true)
  const batch=result.state.batches[0]
  assert.equal(batch.mode,'round')
  assert.equal(batch.limit,4)
  assert.equal(batch.concurrency,2)
  while(s.busy)await next()
  assert.equal(calls.length-before,4)
  assert.equal(s.project(projectId).tasks.filter(t=>t.status==='review').length,2)
  assert.equal(s.project(projectId).tasks.find(t=>t.depends.length).status,'todo')
})
