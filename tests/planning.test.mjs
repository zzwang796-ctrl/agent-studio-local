import test from 'node:test'
import assert from 'node:assert/strict'
import {Studio} from '../studio.mjs'
import {makeProject,proposedPlan,createTask,demoOutput} from '../domain.mjs'
test('负责人拆解只占一个授权步骤，不能自动扩大模型调用范围',async ctx=>{
  const seen=[]
  const proposal={summary:'先设计，再复核。',steps:[{agent:'designer',note:'提供排版'},{agent:'reviewer',note:'检查兼容性'}]}
  const a=new Studio(':memory:',async ({agent,prompt})=>{
    seen.push(agent.id)
    if(agent.id==='lead')return {text:JSON.stringify(proposal)}
    assert.match(prompt,/提供排版/)
    return {text:'完成 '+agent.name}
  })
  ctx.after(()=>a.close())
  a.change({type:'newProject',name:'旧版团队',prefix:'OLD',subscription:true})
  const project=a.snapshot().projects.find(p=>p.subscription)
  assert.equal(project.members.every(m=>m.provider==='codex'),true)
  const projectId=project.id
  const {taskId}=a.change({type:'create',projectId,title:'用户需求',steps:[{agent:'lead'}],autoPlan:true})
  const args={projectId,taskId,auto:true,confirm:true}
  const first=a.preview(args)
  assert.equal(first.actors.length,1)
  assert.match(first.prompt,/只返回一个 JSON/)
  a.run({...args,stamp:first.stamp})
  await a.jobs.get(taskId).finished
  assert.deepEqual(seen,['lead'])
  const t=a.project(projectId).tasks[0]
  assert.equal(t.status,'paused')
  assert.equal(t.index,1)
  assert.equal(t.steps.length,3)
  assert.ok(t.proposed)
  assert.throws(()=>a.run({...args,stamp:first.stamp}),/更新/)
  const second=a.preview(args)
  assert.equal(second.actors.length,2)
  a.run({...args,stamp:second.stamp})
  await a.jobs.get(taskId).finished
  assert.deepEqual(seen,['lead','designer','reviewer'])
  assert.equal(a.project(projectId).tasks[0].status,'review')
  a.change({type:'rework',projectId,taskId,index:0,text:'重新规划'})
  assert.equal(a.project(projectId).tasks[0].steps.length,1)
})
test('无效编排不能创建陌生目标、空指令或超过五个步骤',()=>{
  const p=makeProject('QA','QA',true)
  const t=createTask(p,{title:'用户需求',autoPlan:true,steps:[{agent:'claude'}]})
  assert.equal(proposedPlan(p,demoOutput(p,t)).steps.length,3)
  assert.equal(proposedPlan(p,'{}'),null)
  assert.equal(proposedPlan(p,'hello'),null)
  for(const steps of [[{agent:'remote',note:'unsafe'}],[{agent:'codex',note:''}],Array(6).fill({agent:'codex',note:'run'})]){
    assert.equal(proposedPlan(p,JSON.stringify({steps})),null)
  }
})

