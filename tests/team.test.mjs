import test from 'node:test'
import assert from 'node:assert/strict'
import {Studio} from '../studio.mjs'
import {setImmediate as next} from 'node:timers/promises'
function setup(ctx,generate){
  const s=new Studio(':memory:',generate)
  ctx.after(()=>s.close())
  const {projectId:pid}=s.change({type:'newProject',name:'聊天测试',prefix:'TT',subscription:true})
  const send=(part={})=>s.change({projectId:pid,type:'teamChat',to:'lead',text:'消息',provider:'codex',confirm:true,...part})
  const finish=()=>s.chats.get(pid).finished
  const project=()=>s.project(pid)
  return {s,pid,send,finish,project}
}
test('指名成员单次回复，历史隔离，普通留言不触发，阻止重复请求',async ctx=>{
  const calls=[]
  const {s,pid,send,finish,project}=setup(ctx,async a=>{calls.push(a);a.progress('generating');return {text:'答复'}})
  s.change({type:'note',text:'旧留言',projectId:pid})
  assert.equal(calls.length,0)
  assert.throws(()=>send({confirm:false}))
  assert.throws(()=>send({provider:'deepseek'}))
  const {messageId}=send({to:'designer'})
  assert.throws(()=>send())
  assert.ok(s.busy&&s.realBusy())
  await finish()
  assert.equal(calls.length,1)
  assert.equal(calls[0].agent.id,'designer')
  assert.ok(!calls[0].prompt.includes('旧留言'))
  assert.equal(project().messages.at(-2).delivery,'done')
  assert.equal(project().messages.at(-1).replyTo,messageId)
  assert.equal(s.busy,false)
})
test('邀请 DeepSeek 须确认，拒绝不更改成员，不会重复添加',async ctx=>{
  const {s,pid,send,finish,project}=setup(ctx,async()=>({text:'邀请建议'}))
  for(const approve of [false,true]){
    send({text:'把deepseek拉进来'})
    await finish()
    const msg=project().messages.at(-1)
    assert.equal(msg.offer.provider,'deepseek')
    assert.equal(project().members.length,4)
    const op={type:'decideOffer',projectId:pid,messageId:msg.id,approve}
    s.change(op)
    assert.throws(()=>s.change(op))
    assert.equal(project().members.length,approve?5:4)
  }
})
test('团队聊天的建议按全局专长纠正错派，采纳后沿用预览负责人',async ctx=>{
  const reply={reply:'建议分工',tasks:[{owner:'lead',title:'设计登录页布局'}]}
  const {s,pid,send,finish,project}=setup(ctx,async()=>({text:JSON.stringify(reply)}))
  s.edit(pid,p=>{
    p.company={lead:'lead',goal:'交互设计'}
    Object.assign(p.members[2],{provider:'antigravity',model:'gemini-4-hydrogen-low'})
  })
  s.antigravity={installed:true,ready:true}
  s.account={ready:true,windows:[{minutes:300,remaining:80}]}
  send({text:'请安排设计'})
  await finish()
  const msg=project().messages.at(-1)
  assert.equal(msg.offer.tasks[0].owner,'designer')
  s.change({type:'decideOffer',messageId:msg.id,approve:true,projectId:pid})
  assert.equal(project().tasks[0].steps[0].agent,'designer')
  assert.match(s.preview({projectId:pid,taskId:project().tasks[0].id}).prompt,/界面设计与前端原型/)
})
test('单独指定主管回应，确认分工后创建公司任务，任务聊天不更改执行状态',async ctx=>{
  const {s,pid,send,finish,project}=setup(ctx,async()=>({text:JSON.stringify({reply:'建议',tasks:[{owner:'designer',title:'规范'},{owner:'unknown',title:'忽略'}]})}))
  s.edit(pid,p=>{p.company={lead:'codex',goal:'测试'}})
  send({to:'codex'})
  await finish()
  const msg=project().messages.at(-1)
  assert.equal(msg.from,'codex')
  assert.equal(project().tasks.length,0)
  s.change({type:'decideOffer',messageId:msg.id,approve:true,projectId:pid})
  assert.equal(project().tasks.length,1)
  const task=project().tasks[0]
  assert.deepEqual(task.steps.map(x=>x.agent),['designer','codex'])
  send({taskId:task.id,to:'designer'})
  await finish()
  assert.equal(project().messages.at(-1).taskId,task.id)
  assert.equal(project().messages.at(-1).offer,undefined)
  assert.equal(project().tasks[0].status,'todo')
})
test('停止丢弃迟到结果，失败不泄露原始错误也不自动重发',async ctx=>{
  let release,count=0
  const {s,pid,send,finish,project}=setup(ctx,async()=>{if(++count===1)return new Promise(r=>{release=r});throw Error('private')})
  const {messageId}=send()
  const done=finish()
  await next()
  s.change({type:'stopChat',projectId:pid,messageId})
  release({text:'迟到'})
  await done
  assert.equal(project().messages.at(-1).delivery,'stopped')
  send()
  await finish()
  assert.equal(count,2)
  assert.equal(project().messages.at(-1).delivery,'failed')
  assert.doesNotMatch(JSON.stringify(project()),/private|迟到/)
})
const roster=p=>p.members.map(a=>[a.id,a.provider,a.model])
test('全体逐人回复，共用订阅串行、同轮上下文隔离、主管只发一次邀请',async ctx=>{
  let running=0,max=0
  const calls=[]
  const {s,project,send,finish}=setup(ctx,async({agent,prompt,progress})=>{
    max=Math.max(max,++running)
    calls.push(agent.id)
    assert.ok(!prompt.includes('同轮回复'))
    progress('generating')
    await next()
    running--
    return {text:'同轮回复'+agent.id}
  })
  assert.throws(()=>send({to:'all'}))
  assert.throws(()=>send({to:'all',roster:roster(project()).slice(1)}))
  const {messageId}=send({to:'all',roster:roster(project()),text:'把deepseek拉进来'})
  const done=finish()
  await next()
  assert.deepEqual(Object.values(s.snapshot().chats[0].phases),['thinking','queued','queued','queued'])
  await done
  assert.equal(max,1)
  assert.deepEqual(calls,project().members.map(a=>a.id))
  assert.equal(project().messages.filter(m=>m.replyTo===messageId).length,4)
  assert.equal(project().messages.filter(m=>m.offer).length,1)
  assert.equal(project().messages[0].delivery,'done')
})
test('不同服务并行，单个失败或没有密钥不影响其他成员',async ctx=>{
  let running=0,max=0
  const {s,pid,send,finish,project}=setup(ctx,async({agent})=>{
    max=Math.max(max,++running)
    await next()
    running--
    if(agent.provider==='deepseek')throw Error('private')
    return {text:'完成'}
  })
  s.edit(pid,p=>{p.members[1].provider='deepseek';p.members[2].provider='gemini'})
  s.hasKey=k=>k!=='gemini'
  send({to:'all',roster:roster(project())})
  await finish()
  assert.equal(max,2)
  const m=project().messages[0]
  assert.equal(m.delivery,'partial')
  assert.equal(m.failures.length,2)
  assert.deepEqual(m.answered,['lead','reviewer'])
  assert.doesNotMatch(JSON.stringify(m),/private/)
})
test('中止全体回复后保留已完成内容，排队成员不再启动',async ctx=>{
  let count=0,release
  const {s,pid,send,finish,project}=setup(ctx,async()=>++count===1?{text:'先完成'}:new Promise(r=>{release=r}))
  const {messageId}=send({to:'all',roster:roster(project())})
  const done=finish()
  await next()
  s.change({type:'stopChat',projectId:pid,messageId})
  release({text:'迟到'})
  await done
  assert.equal(count,2)
  assert.equal(project().messages.length,2)
  assert.equal(project().messages[0].delivery,'stopped')
  assert.equal(project().messages[1].text,'先完成')
})
