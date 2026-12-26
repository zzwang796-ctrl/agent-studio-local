import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setImmediate as next} from 'node:timers/promises'
import {Studio} from '../studio.mjs'
import {validatePlan,agentFor} from '../company.mjs'
import {samplePlan} from '../samples.mjs'

const sample=async({demo})=>({text:demo})
function newStudio(ctx,gen=sample){
  const s=new Studio(':memory:',gen)
  ctx.after(()=>s.close())
  return s
}
const offline={provider:'codex',demo:true}
async function propose(s,options={}){
  const {draftId}=s.change({type:'draft',...offline,goal:'设计一张网页',...options})
  const job=[...s.inbox.jobs.values()].find(j=>j.draftId===draftId)
  if(job)await job.finished
  return s.inbox.get(draftId)
}
async function establish(s,options={}){
  const d=await propose(s,options)
  assert.equal(d.status,'ready',d.error)
  const {projectId}=s.change({type:'establish',draftId:d.id})
  return projectId
}
function run(s,pid,opts={}){
  const args={type:'dispatch',projectId:pid,mode:'auto',concurrency:2,...opts}
  const {max,stamp}=s.dispatch.preview(args)
  return s.change({limit:max,stamp,...args})
}
async function finish(s){
  for(let i=0;i<60&&s.busy;i++)await next()
  assert.ok(!s.busy,'应该停下')
}
test('私聊按模型和演练隔离，能重开话题，只有明确指派才读取选定的近期消息',async ctx=>{
  const prompts=[]
  const s=newStudio(ctx,async x=>{prompts.push(x.prompt);return sample(x)})
  assert.equal(s.projects.size,1)
  s.change({type:'direct',...offline,text:'独立私聊的代号一'})
  await finish(s)
  const messages=s.inbox.thread(offline).messages
  assert.deepEqual(messages.map(m=>m.from),['me','codex'])
  assert.ok(!JSON.stringify(s.snapshot()).includes('独立私聊的代号一'))
  assert.equal(s.inbox.thread({...offline,demo:false}).messages.length,0)
  assert.equal(s.inbox.thread({...offline,provider:'claude'}).messages.length,0)
  assert.equal(s.snapshot().proposals.length,0)
  await propose(s)
  assert.doesNotMatch(prompts.at(-1),/独立私聊/)
  const draft=await propose(s,{contextHead:messages.at(-1).id})
  assert.match(prompts.at(-1),/独立私聊/)
  assert.equal(s.projects.size,1)
  const {projectId}=s.change({type:'establish',draftId:draft.id})
  assert.equal(s.projects.size,2)
  assert.doesNotMatch(JSON.stringify(s.project(projectId)),/独立私聊/)
  assert.throws(()=>s.change({type:'establish',draftId:draft.id}),/已处理/)
  s.change({type:'newTopic',...offline})
  assert.throws(()=>s.change({...offline,type:'draft',goal:'x',contextHead:messages.at(-1).id}),/新消息/)
  s.change({type:'direct',...offline,text:'新问题'})
  await finish(s)
  assert.doesNotMatch(prompts.at(-1),/独立私聊/)
})
test('主管按需独立交付或组队，真实请求需要授权，未连接的来源不能入组',async ctx=>{
  const s=newStudio(ctx)
  s.hasKey=()=>false
  assert.throws(()=>s.change({type:'direct',demo:false,provider:'codex',text:'hi'}),/确认/)
  assert.throws(()=>s.change({type:'draft',demo:false,provider:'deepseek',goal:'hi',confirm:true}),/密钥/)
  const id=await establish(s,{goal:'翻译一句话'})
  assert.equal(s.project(id).members.length,1)
  const another=await establish(s,{goal:'整理一份文稿',provider:'gemini'})
  const p=s.project(another)
  assert.equal(p.members.length,3)
  assert.equal(p.members[0].provider,'gemini')
  assert.ok(!p.members.some(m=>m.id==='reviewer'))
  assert.ok(!s.project(id).tasks.some(t=>p.tasks.find(r=>r.id===t.id)))
  const agent=agentFor('codex')
  const plan=JSON.parse(samplePlan({goal:'网页',agent}))
  assert.throws(()=>validatePlan(plan,['codex'],agent),/不可用/)
  const allowed=['gemini','claude','deepseek','codex']
  plan.chapters[0].tasks[0].depends=['site']
  assert.throws(()=>validatePlan(plan,allowed,agent),/依赖/)
  plan.chapters[0].tasks[0].depends=[]
  plan.people[1].key=plan.people[0].key
  assert.throws(()=>validatePlan(plan,allowed,agent),/重复/)
})
test('两个任务并行，主管串行审核，退回一次后重做，合并上游交付，人工验收后仍能退回',async ctx=>{
  const s=newStudio(ctx)
  const pid=await establish(s,{goal:'网页，演示返工',files:[{path:'seed.md',content:'起始材料'}]})
  const project=()=>s.project(pid)
  const [a,b,c]=project().tasks
  assert.equal(project().members.length,4)
  assert.throws(()=>s.preview({projectId:pid,taskId:c.id}),/上游/)
  const prompts=[],running=new Set()
  let peak=0
  s.generate=async x=>{
    assert.ok(!running.has(x.agent.id))
    running.add(x.agent.id)
    peak=Math.max(peak,running.size)
    prompts.push(x.prompt)
    await next()
    running.delete(x.agent.id)
    return sample(x)
  }
  run(s,pid)
  assert.equal(s.jobs.size,2)
  assert.throws(()=>s.change({type:'member',projectId:pid}),/暂停/)
  await finish(s)
  assert.equal(peak,2)
  assert.equal(prompts.length,8)
  assert.equal(project().tasks[0].reworks,1)
  assert.ok(project().tasks.every(t=>t.status==='review'))
  const integrator=prompts.find(x=>x.includes('任务：整合静态网页'))
  assert.match(integrator,/验收条件/)
  assert.ok(integrator.includes(a.code+'.md')&&integrator.includes(b.code+'.md'))
  assert.ok(prompts.every(x=>x.includes('起始材料')))
  const work=project().tasks[0]
  assert.equal(work.versions,3)
  assert.ok(project().messages.some(m=>m.kind==='rework'&&m.from==='lead'))
  assert.ok(project().messages.some(m=>m.kind==='handoff'&&m.to==='lead'))
  assert.ok(s.book.read(project(),project().tasks[2])['index.html'])
  s.change({type:'accept',projectId:pid,taskId:c.id})
  s.change({type:'rework',projectId:pid,taskId:a.id,index:0,text:'调整布局'})
  assert.equal(project().tasks[2].status,'paused')
  assert.equal(project().tasks[2].index,0)
  assert.equal(project().tasks[1].status,'review')
  assert.throws(()=>s.preview({projectId:pid,taskId:c.id}),/上游/)
})
test('执行范围有次数上限，陈旧确认无效，分轮模式不擅自推进后续任务',async ctx=>{
  const s=newStudio(ctx),pid=await establish(s)
  const b={projectId:pid,mode:'auto'}
  const stale=s.dispatch.preview(b)
  s.change({type:'note',projectId:pid,text:'新约束'})
  assert.throws(()=>run(s,pid,{stamp:stale.stamp}),/变更/)
  assert.throws(()=>run(s,pid,{limit:100}),/上限/)
  run(s,pid,{limit:1})
  await finish(s)
  assert.equal(s.project(pid).company.calls,1)
  run(s,pid,{mode:'round'})
  await finish(s)
  assert.deepEqual(s.project(pid).tasks.map(t=>t.status),['review','review','todo'])
  run(s,pid,{mode:'round'})
  await finish(s)
  assert.equal(s.project(pid).company.calls,6)
})
test('停止整组丢弃迟到的结果，取消私聊同样不会写入，授权不复用',async ctx=>{
  const s=newStudio(ctx),pid=await establish(s)
  const callbacks=[]
  s.generate=()=>new Promise(resolve=>callbacks.push(resolve))
  run(s,pid)
  const jobs=[...s.jobs.values()]
  assert.equal(jobs.length,2)
  s.change({type:'pauseDispatch',projectId:pid})
  const {requestId}=s.change({type:'direct',...offline,text:'取消'})
  const direct=[...s.inbox.jobs.values()][0]
  s.change({type:'cancelRequest',requestId})
  for(const done of callbacks)done({text:'迟到'})
  await Promise.all([...jobs,direct].map(j=>j.finished))
  assert.ok(!s.busy)
  assert.deepEqual(s.project(pid).tasks.map(t=>t.status),['paused','paused','todo'])
  assert.doesNotMatch(JSON.stringify([s.snapshot(),s.inbox.thread(offline)]),/迟到/)
})
test('重连后从指定失败任务继续项目，返工后交接，过期重试无效',async ctx=>{
  const s=newStudio(ctx)
  const pid=await establish(s,{goal:'网页，演示返工'})
  const [a,b]=s.project(pid).tasks
  s.edit(pid,p=>{p.tasks[0].status='error';p.tasks[1].status='paused'})
  const opts={resumeId:a.id,concurrency:1}
  const plan=s.dispatch.preview({projectId:pid,mode:'auto',...opts})
  assert.equal(plan.tasks[0],a.id)
  assert.ok(plan.tasks.includes(b.id))
  run(s,pid,opts)
  await finish(s)
  assert.equal(s.project(pid).tasks[0].status,'review')
  assert.throws(()=>run(s,pid,opts),/变化/)
})
test('异常审核不会判通过，连续退回有上限，用户补充要求停止派单',async ctx=>{
  const s=newStudio(ctx)
  for(const reply of ['invalid','changes','note','ask']){
    const pid=await establish(s,{goal:'单人任务'})
    let count=0
    s.generate=async x=>{
      count++
      if(reply==='note')s.change({type:'note',projectId:pid,text:'请等我补充要求'})
      if(count%2===1)return sample(x)
      return {text:reply==='invalid'?'无法判断':JSON.stringify({verdict:reply,text:'意见'})}
    }
    run(s,pid)
    await finish(s)
    assert.equal(count,({invalid:2,changes:4,note:1,ask:2})[reply])
    assert.equal(s.project(pid).tasks[0].status,({invalid:'error',changes:'paused',note:'paused',ask:'waiting'})[reply])
    s.generate=sample
  }
})
test('真实模式使用注入的离线模型，单一订阅可扮演多个角色，确认后才能调度',async ctx=>{
  const agent=agentFor('codex')
  const plan=JSON.parse(samplePlan({goal:'一份报告',agent}))
  plan.people.forEach(m=>{m.provider='codex'})
  const seen=[]
  const s=newStudio(ctx,async ({agent,prompt,demo})=>{
    assert.ok(!demo)
    seen.push(agent.id)
    const text=seen.length===1?JSON.stringify(plan):agent.id==='lead'?JSON.stringify({verdict:'approve',text:'审核通过'}):JSON.stringify({text:'汇报',files:[{path:'交付.md',content:'实测材料'}]})
    return {text}
  })
  const pid=await establish(s,{demo:false,confirm:true,goal:'报告'})
  assert.equal(seen.length,1)
  assert.throws(()=>run(s,pid),/确认/)
  run(s,pid,{confirm:true})
  assert.throws(()=>s.change({type:'direct',demo:false,provider:'codex',text:'问题',confirm:true}),/其他真实调用/)
  await finish(s)
  assert.deepEqual(seen,['codex','role-outline','role-editor','lead','lead','role-editor','lead'])
  assert.equal(s.project(pid).tasks[2].status,'review')
})
test('重新打开数据库保留私聊、草案与独立公司，运行授权不落盘',async ctx=>{
  const root=mkdtempSync(join(tmpdir(),'agent-company-'))
  const file=join(root,'db')
  let s=new Studio(file,sample)
  ctx.after(()=>{s.close();rmSync(root,{recursive:true,force:true})})
  s.change({type:'direct',...offline,text:'测试历史'})
  await finish(s)
  const d=await propose(s)
  const pid=await establish(s)
  s.generate=()=>new Promise(()=>{})
  run(s,pid)
  s.close()
  s=new Studio(file,sample)
  assert.equal(s.inbox.thread(offline).messages[0].text,'测试历史')
  assert.equal(s.inbox.get(d.id).status,'ready')
  assert.equal(s.project(pid).tasks[0].status,'paused')
  assert.ok(!s.busy)
})


test('保存分工能重开，重复编辑或创建不能覆盖较新的方案',async ctx=>{
  const s=newStudio(ctx),draft=await propose(s)
  const plan=draft.plan
  plan.name='新工作室'
  plan.chapters[0].tasks[1].owner='design'
  const b={type:'updateDraft',draftId:draft.id,plan}
  const {version}=s.change(b)
  assert.equal(s.inbox.get(draft.id).plan.name,'新工作室')
  assert.equal(s.inbox.get(draft.id).plan.people.length,2)
  assert.throws(()=>s.change(b),/其他窗口/)
  assert.throws(()=>s.change({...b,type:'establish'}),/其他窗口/)
  const {projectId}=s.change({type:'establish',draftId:draft.id,version})
  assert.equal(s.project(projectId).members.length,3)
  assert.equal(s.project(projectId).tasks[1].steps[0].agent,'role-design')
})
test('追加子任务、批量建章和自动转交保留依赖与原始交付，不能引用别的公司',async ctx=>{
  const s=newStudio(ctx),pid=await establish(s),other=await establish(s)
  const project=()=>s.project(pid),[first,second,third]=project().tasks
  const add={type:'create',projectId:pid,title:'写发布说明',owner:'role-copy',depends:[third.id]}
  assert.throws(()=>s.change({...add,depends:[s.project(other).tasks[0].id]}),/不存在/)
  const {taskId}=s.change(add)
  const task=()=>project().tasks.find(t=>t.id===taskId)
  assert.deepEqual(task().depends,[third.id])
  assert.equal(task().steps[1].review,true)
  assert.throws(()=>s.change({type:'manual',taskId,projectId:pid,text:'跳过',index:0}),/依赖/)
  s.change({type:'chapter',title:'新增章节',projectId:pid,color:'rose',titles:['内容 1','内容 2'],steps:[{agent:'lead'}]})
  assert.equal(project().tasks.filter(t=>t.depends).length,6)
  run(s,pid)
  await finish(s)
  assert.equal(task().status,'review')
  const copies=project().messages.filter(m=>m.kind==='transfer')
  assert.equal(copies.length,3)
  for(const t of [first,second,third]){
    const current=project().tasks.find(x=>x.id===t.id)
    const forwarded=copies.find(x=>x.source===current.head)
    assert.equal(forwarded.from,current.steps[0].agent)
    assert.ok(s.book.inspect(project(),forwarded.source))
  }
})
test('私聊失败不会泄漏服务异常，组队格式错误和截断都不能成立公司',async ctx=>{
  const s=newStudio(ctx,async()=>{throw Error('secret-key')})
  s.change({type:'direct',...offline,text:'测试失败'})
  await finish(s)
  assert.doesNotMatch(JSON.stringify(s.inbox.thread(offline)),/secret-key/)
  for(const res of [{text:'{}'},{text:'无效',truncated:true}]){
    s.generate=async()=>res
    const d=await propose(s)
    assert.equal(d.status,'error')
    assert.throws(()=>s.change({type:'establish',draftId:d.id}))
    s.change({type:'dismissDraft',draftId:d.id})
  }
  assert.equal(s.projects.size,1)
  assert.equal(s.snapshot().proposals.length,0)
})


test('私聊等待期间显示从发出开始的耗时，重连不重置计时，结果包含实际时长',async ctx=>{
  let reply,phase
  const s=newStudio(ctx,({progress})=>new Promise(resolve=>{reply=resolve;phase=progress;progress('generating')}))
  const before=Date.now()
  s.change({type:'direct',...offline,text:'私聊内容'})
  const start=s.snapshot().requests[0].start
  assert.ok(start>=before&&start<=Date.now())
  phase('reconnecting')
  const waiting=s.snapshot().requests[0]
  assert.equal(waiting.phase,'reconnecting')
  assert.equal(waiting.start,start)
  assert.equal(waiting.deadline-start,180000)
  assert.doesNotMatch(JSON.stringify(waiting),/私聊内容/)
  reply({text:'ok'})
  await finish(s)
  assert.equal(s.snapshot().requests.length,0)
  const result=s.inbox.thread(offline).messages.at(-1)
  assert.ok(result.duration>=0&&result.duration<=Date.now()-before)
})

