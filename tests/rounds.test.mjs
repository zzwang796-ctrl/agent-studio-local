import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as next} from 'node:timers/promises'
import {Studio} from '../studio.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

function setup(ctx,generate){
  const calls=[]
  const s=new Studio(':memory:',async request=>{
    calls.push(request)
    request.progress('generating')
    return {text:await generate(request,calls.length)}
  })
  ctx.after(()=>s.close())
  const {projectId:pid}=s.change({type:'newProject',name:'消息轮次',prefix:'TC',subscription:true})
  const p=()=>s.project(pid),job=()=>s.chats.get(pid)
  const roster=ids=>ids.map(id=>p().members.find(a=>a.id===id)).map(a=>[a.id,a.provider,a.model])
  const send=b=>s.change({projectId:pid,confirm:true,...b})
  function start(text='共同讨论'){
    return send({type:'teamChat',to:'all',text,roster:roster(p().members.map(a=>a.id))}).messageId
  }
  const root=id=>p().messages.find(m=>m.id===id)
  const answers=id=>p().messages.filter(m=>m.replyTo===id&&m.kind==='answer')
  const retry=(id,...targets)=>({type:'retryChat',messageId:id,attempt:root(id).attempt||0,targets,roster:roster(targets)})
  const summary=id=>({type:'summarizeChat',messageId:id,attempt:root(id).attempt||0,sourceIds:answers(id).map(m=>m.id),roster:roster([p().company?.lead||p().members[0].id])})
  return {s,pid,p,job,send,start,root,answers,retry,summary,calls}
}
test('补发只请求选中的未回复成员，保留原问题与上下文，拒绝过期确认',async ctx=>{
  let fail=true
  const {s,pid,p,job,send,start,root,answers,retry,calls}=setup(ctx,({agent})=>{
    if(fail&&agent.id!=='lead')throw Error('never expose this')
    return '公开答复 '+agent.id
  })
  const id=start('讨论项目分工')
  await job().finished
  assert.equal(root(id).delivery,'partial')
  const first=answers(id)[0]
  send({type:'note',text:'后续留言'})
  const op=retry(id,'designer')
  for(const invalid of [{confirm:false},{targets:[]},{targets:['designer','designer']},{roster:[]},{attempt:3},retry(id,'lead')]){
    assert.throws(()=>send({...op,...invalid}))
  }
  assert.equal(calls.length,4)
  fail=false
  send({...op,text:'替换问题',taskId:'错误任务'})
  await job().finished
  assert.equal(calls.length,5)
  assert.equal(calls.at(-1).prompt,calls.find(x=>x.agent.id==='designer').prompt)
  assert.doesNotMatch(calls.at(-1).prompt,/后续留言|公开答复 lead|替换问题/)
  assert.deepEqual(answers(id)[0],first)
  assert.equal(root(id).delivery,'partial')
  assert.equal(root(id).failures.length,2)
  assert.throws(()=>send(op))
  const rest=retry(id,...root(id).failures.map(f=>f.id))
  s.edit(pid,d=>{d.members.at(-1).model='new-model'})
  assert.throws(()=>send(rest))
  send(retry(id,...root(id).failures.map(f=>f.id)))
  await job().finished
  assert.equal(calls.length,7)
  assert.equal(root(id).delivery,'done')
  assert.equal(answers(id).length,4)
  assert.equal(p().messages.filter(m=>m.kind==='chat').length,1)
  assert.doesNotMatch(JSON.stringify(s.snapshot()),/never expose this/)
})
test('单独停掉排队与生成中的成员，保留其他回复，迟到结果不能影响新一轮',async ctx=>{
  const hold=Promise.withResolvers()
  const {s,job,start,root,answers,send,retry,calls}=setup(ctx,({agent},n)=>n===1?hold.promise:'完成 '+agent.id)
  const id=start()
  const done=job().finished
  await next()
  const snap=s.snapshot().chats[0]
  assert.ok(snap.starts.lead>=snap.start)
  assert.equal(snap.starts.designer,undefined)
  const stop={type:'stopChat',messageId:id,attempt:0}
  assert.throws(()=>send({...stop,memberId:'unknown'}))
  send({...stop,memberId:'designer'})
  assert.throws(()=>send({...stop,memberId:'designer'}))
  send({...stop,memberId:'lead'})
  assert.equal(calls[0].signal.aborted,true)
  hold.resolve('迟到消息')
  await done
  assert.equal(calls.length,3)
  assert.equal(root(id).delivery,'partial')
  assert.equal(answers(id).length,2)
  assert.doesNotMatch(JSON.stringify(answers(id)),/迟到消息/)
  send(retry(id,'lead','designer'))
  assert.throws(()=>send(stop))
  await job().finished
  assert.equal(root(id).delivery,'done')
  assert.equal(answers(id).length,4)
})
test('主管只收到本轮公开答复，汇总另存且保留原回复，采纳前不创建任务',async ctx=>{
  const {s,pid,job,p,send,start,root,answers,summary,calls}=setup(ctx,({agent},n)=>
    n===5?JSON.stringify({reply:'有三点共识',tasks:[{owner:'designer',title:'制定规范'}]}):'各自的答复 '+agent.id)
  s.edit(pid,d=>{d.company={lead:'codex',goal:'分工测试'}})
  send({type:'note',text:'无关的前文'})
  const id=start('建议怎么分工')
  await job().finished
  send({type:'note',text:'其他项目内容'})
  const op=summary(id)
  for(const invalid of [{confirm:false},{roster:[]},{sourceIds:[]},{sourceIds:op.sourceIds.slice(1)}])assert.throws(()=>send({...op,...invalid}))
  send(op)
  assert.equal(root(id).delivery,'done')
  assert.equal(job().mode,'summary')
  assert.throws(()=>send(op))
  await job().finished
  const msg=p().messages.at(-1)
  assert.equal(calls.length,5)
  assert.equal(calls.at(-1).agent.id,'codex')
  assert.match(calls.at(-1).prompt,/建议怎么分工/)
  for(const m of answers(id))assert.ok(calls.at(-1).prompt.includes(m.text))
  assert.doesNotMatch(calls.at(-1).prompt,/无关的前文|其他项目内容/)
  assert.equal(msg.kind,'summary')
  assert.equal(msg.replyTo,id)
  assert.deepEqual(msg.sourceIds,op.sourceIds)
  assert.equal(msg.text,'有三点共识')
  assert.equal(root(id).summary.status,'done')
  assert.equal(answers(id).length,4)
  assert.throws(()=>send(summary(id)))
  assert.equal(p().tasks.length,0)
  send({type:'decideOffer',messageId:msg.id,approve:true})
  assert.equal(p().tasks.length,1)
})
test('部分回复可汇总，停止与失败不会破坏已收回复，补齐后可再次汇总',async ctx=>{
  const hold=Promise.withResolvers()
  const {job,p,send,start,root,answers,summary,retry,calls}=setup(ctx,(_,n)=>{
    if(n===4||n===6)throw Error('private')
    return n===5?hold.promise:'公开消息 '+n
  })
  const id=start()
  await job().finished
  const saved=answers(id)
  send(summary(id))
  const first=job().finished
  await next()
  send({type:'stopChat',messageId:id,attempt:root(id).attempt})
  assert.equal(root(id).summary.status,'stopped')
  send(summary(id))
  await job().finished
  hold.resolve('过期汇总')
  await first
  assert.equal(root(id).summary.status,'failed')
  assert.equal(root(id).delivery,'partial')
  assert.deepEqual(answers(id),saved)
  assert.doesNotMatch(JSON.stringify(p()),/过期汇总|private/)
  send(summary(id))
  await job().finished
  const missing=root(id).failures[0].id
  send(retry(id,missing))
  await job().finished
  send(summary(id))
  await job().finished
  assert.deepEqual(p().messages.filter(m=>m.kind==='summary').map(m=>m.sourceIds.length),[3,4])
  assert.equal(calls.length,9)
})
test('旧版单成员消息只可补发给原收件人，拒绝对普通留言或单人答复发起汇总',async ctx=>{
  const {job,send,root,answers,retry,summary,calls}=setup(ctx,(_,n)=>{if(n===1)throw Error();return '已收到'})
  const {messageId:id}=send({type:'teamChat',to:'designer',text:'单独提问',provider:'codex'})
  await job().finished
  assert.equal(root(id).delivery,'failed')
  assert.throws(()=>send(retry(id,'lead')))
  send(retry(id,'designer'))
  await job().finished
  assert.equal(answers(id).length,1)
  assert.equal(root(id).delivery,'done')
  assert.equal(root(id).failure,undefined)
  assert.throws(()=>send(summary(id)))
  assert.throws(()=>send(retry(id,'designer')))
  assert.throws(()=>send(retry(answers(id)[0].id,'designer')))
  assert.equal(calls.length,2)
})

test('指定多人只投递给所选成员，名单与模型必须一致，留言不调用模型',async ctx=>{
  const {s,pid,p,send,job,root,answers,calls,retry}=setup(ctx,({agent})=>'答复 '+agent.id)
  const members=p().members.filter(m=>['lead','designer'].includes(m.id))
  const op={type:'teamChat',text:'一起复核',to:'group',targets:members.map(m=>m.id),roster:members.map(m=>[m.id,m.provider,m.model])}
  for(const changes of [{confirm:false},{targets:['lead']},{targets:['lead','lead']},{targets:['lead','unknown']},{roster:op.roster.slice(1)}]){
    assert.throws(()=>send({...op,...changes}))
  }
  const {messageId}=send({...op,type:'note'})
  assert.equal(s.chats.has(pid),false)
  assert.deepEqual(root(messageId).recipients,op.targets)
  const {messageId:id}=send(op)
  await job().finished
  assert.deepEqual(calls.map(c=>c.agent.id),op.targets)
  assert.deepEqual(root(id).recipients,op.targets)
  assert.equal(root(id).delivery,'done')
  assert.equal(answers(id).length,2)
  assert.throws(()=>send(retry(id,'reviewer')))
})

test('服务重启会结束中断的汇总和补发，保留原答复，不会再次请求模型',async ctx=>{
  const dir=mkdtempSync(join(tmpdir(),'rounds-'))
  const db=join(dir,'qa.sqlite')
  let calls=0
  let s=new Studio(db,async()=>({text:'已回应 '+(++calls)}))
  ctx.after(()=>{s.close();rmSync(dir,{recursive:true,force:true})})
  const {projectId}=s.change({type:'newProject',name:'恢复轮次',prefix:'CH',subscription:true})
  const roster=s.project(projectId).members.map(m=>[m.id,m.provider,m.model])
  const send=()=>s.change({projectId,type:'teamChat',to:'all',text:'分工',confirm:true,roster}).messageId
  const a=send()
  await s.chats.get(projectId).finished
  const b=send()
  await s.chats.get(projectId).finished
  s.edit(projectId,p=>{
    p.messages.find(m=>m.id===a).summary={status:'sent'}
    const root=p.messages.find(m=>m.id===b)
    root.delivery='sent'
    root.attempt=1
    root.answered.pop()
    p.messages.pop()
  })
  s.close()
  s=new Studio(db,async()=>{calls++;return {text:'新回复'}})
  const messages=s.project(projectId).messages
  assert.equal(calls,8)
  assert.equal(s.busy,false)
  assert.equal(messages.find(m=>m.id===a).delivery,'done')
  assert.equal(messages.find(m=>m.id===a).summary.status,'stopped')
  assert.equal(messages.find(m=>m.id===b).delivery,'stopped')
  assert.equal(messages.filter(m=>m.replyTo===b).length,3)
  s.change({projectId,type:'retryChat',messageId:b,targets:[roster.at(-1)[0]],roster:roster.slice(-1),attempt:1,confirm:true})
  await s.chats.get(projectId).finished
  assert.equal(calls,9)
  assert.equal(s.project(projectId).messages.find(m=>m.id===b).delivery,'done')
})
test('任务内补发保持原频道，汇总截取长回复，不含其他任务或文件',async ctx=>{
  const {send,job,root,answers,retry,summary,calls,p}=setup(ctx,(_,n)=>{
    if(n===2)throw Error('模拟超时')
    return n===1?'长'.repeat(3000)+'截掉的内容':'回复 '+n
  })
  const create=title=>send({type:'create',title,brief:'任务说明 '+title,fileMode:true,steps:[{agent:'lead'}]}).taskId
  const taskId=create('原始任务'),other=create('另一项任务')
  send({type:'note',taskId:other,text:'不相关的项目信息'})
  send({type:'note',taskId,text:'仅限任务内的备注'})
  const roster=p().members.map(m=>[m.id,m.provider,m.model])
  const {messageId:id}=send({type:'teamChat',taskId,text:'需要建议',to:'all',roster})
  await job().finished
  send({type:'note',taskId,text:'补发之前的新留言'})
  send({...retry(id,roster[1][0]),taskId:other})
  await job().finished
  assert.match(calls.at(-1).prompt,/仅限任务内的备注/)
  assert.doesNotMatch(calls.at(-1).prompt,/另一项任务|不相关的项目信息|补发之前的新留言/)
  assert.ok(answers(id).every(x=>x.taskId===taskId))
  send(summary(id))
  await job().finished
  assert.match(calls.at(-1).prompt,/"truncated":true/)
  assert.doesNotMatch(calls.at(-1).prompt,/任务说明|另一项任务|截掉的内容|任务内的备注|新留言/)
  assert.equal(p().messages.at(-1).taskId,taskId)
  assert.equal(root(id).delivery,'done')
})
test('空白的结构化回复应标出失败，不能当成成功的原始 JSON',async ctx=>{
  const {job,start,root,answers}=setup(ctx,(_,n)=>n===1?'{"reply":" "}' :'正常')
  const id=start()
  await job().finished
  assert.equal(root(id).delivery,'partial')
  assert.equal(answers(id).length,3)
  assert.match(root(id).failures[0].reason,/空白|没有收到/)
})
