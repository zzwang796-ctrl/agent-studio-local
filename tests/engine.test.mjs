import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Studio} from '../studio.mjs'
import {execCodex,parseEvent,guardAccount} from '../codex.mjs'
import {Keyring,callCloud,parseReply,providerRequest,protect} from '../providers.mjs'

function setup(ctx,generate,agents=['codex','gemini','deepseek']){
  const studio=new Studio(':memory:',generate)
  ctx.after(()=>studio.close())
  studio.change({type:'newProject',name:'旧版团队',prefix:'OLD',subscription:false})
  const projectId=studio.snapshot().projects.find(p=>!p.demo&&!p.subscription).id
  const {taskId}=studio.change({type:'create',projectId,title:'准备测试',brief:'验收测试',steps:agents.map(agent=>({agent}))})
  const action=(type,opts={})=>studio.change({type,projectId,taskId,...opts})
  const args={taskId,projectId,auto:true,confirm:true}
  const run=(opts={})=>{
    const req={...args,...opts}
    studio.run({...req,stamp:studio.preview(req).stamp})
    return studio.jobs.get(taskId)?.finished
  }
  return {studio,projectId,taskId,args,action,run,task:()=>studio.project(projectId).tasks[0]}
}
test('发言逐步转交，内容与角色对齐，必须单独验收',async ctx=>{
  const calls=[]
  const s=setup(ctx,async ({agent,prompt})=>{calls.push([agent.name,prompt]);return {text:agent.name+' 的交付'}})
  await s.run()
  assert.equal(s.task().index,3)
  assert.equal(s.task().status,'review')
  assert.deepEqual(calls.map(x=>x[0]),['Codex','Gemini','DeepSeek'])
  assert.match(calls[1][1],/Codex → Gemini\nCodex 的交付/)
  assert.match(calls[2][1],/Gemini → DeepSeek/)
  assert.ok(!calls[2][1].includes('Orbit 官网改版'))
  s.action('accept');assert.equal(s.task().status,'done')
  s.action('rework',{index:1,text:'改进可读性'})
  assert.equal(s.task().index,1)
  assert.equal(s.task().steps[1].output,undefined)
  await s.run({auto:false})
  assert.match(calls.at(-1)[1],/改进可读性/)
  assert.equal(s.task().status,'paused')
})
test('直接调用不能跳过确认，新要求使旧的确认失效',ctx=>{
  const s=setup(ctx)
  const stamp=s.studio.preview(s.args).stamp
  assert.throws(()=>s.studio.run({...s.args,stamp,confirm:false}),/确认/)
  s.action('note',{text:'等待'})
  assert.throws(()=>s.studio.run({...s.args,stamp}),/更新/)
  assert.throws(()=>s.action('accept'),/验收/)
  assert.throws(()=>s.action('manual',{index:1,text:'已完成'}),/变化/)
  assert.equal(s.task().index,0)
})
test('人在运行中补充意见会阻止连续交接',async ctx=>{
  let done
  const s=setup(ctx,()=>new Promise(r=>{done=r}))
  const task=s.run()
  s.action('note',{text:'目标变化'})
  done({text:'已完成'})
  await task
  assert.equal(s.task().status,'paused')
  assert.equal(s.task().index,1)
})
test('停止后迟到的输出不会写入，默认不重试',async ctx=>{
  let done
  const s=setup(ctx,()=>new Promise(r=>{done=r}))
  const task=s.run()
  assert.throws(()=>s.run(),/不能运行/)
  s.action('stop')
  done({text:'旧的输出'})
  await task
  assert.equal(s.task().index,0)
  assert.doesNotMatch(JSON.stringify(s.studio.snapshot()),/旧的输出/)
})
test('确认问题、截断及错误留在当前步骤，不泄露异常中的机密',async ctx=>{
  const s=setup(ctx,async ()=>({text:'[需要确认] 预算？'}))
  await s.run()
  assert.equal(s.task().status,'waiting')
  s.studio.generate=async()=>({text:'回答一半',truncated:true})
  await s.run()
  assert.equal(s.task().status,'waiting')
  s.studio.generate=async()=>{throw Error('key-1234567')}
  await s.run()
  assert.equal(s.task().status,'error')
  assert.equal(s.task().index,0)
  assert.ok(!JSON.stringify(s.studio.snapshot()).includes('key-1234567'))
  s.action('manual',{text:'人工输入结果',index:0})
  assert.equal(s.task().index,1)
})
test('演示、任务和跨项目数据互不串用',ctx=>{
  const s=setup(ctx)
  const demo=s.studio.project('demo')
  assert.ok(demo.messages.length>10)
  assert.throws(()=>s.action('note',{taskId:demo.tasks[0].id,text:'不能串任务'}))
  assert.throws(()=>s.action('member',{name:'重复',role:'x',provider:'toString'}))
  s.action('archive',{archived:true})
  assert.throws(()=>s.run())
  s.action('archive',{archived:false})
  s.action('edit',{index:0,title:'新任务',steps:[{agent:'codex'}],priority:'normal'})
  assert.equal(s.task().title,'新任务')
  assert.equal(s.task().steps.length,1)
})
test('数据库重开后将未完成的运行转为暂停',()=>{
  const dir=mkdtempSync(join(tmpdir(),'studio-test-'))
  const path=join(dir,'local.sqlite')
  let db
  try{
    db=new Studio(path)
    db.edit('demo',p=>{p.tasks[0].status='working'})
    db.close()
    db=new Studio(path)
    assert.equal(db.project('demo').tasks[0].status,'paused')
    assert.equal(db.project('demo').messages.at(-1).kind,'stopped')
  }finally{db.close();rmSync(dir,{recursive:true,force:true})}
})
test('五小时保护线、无余量和丢失额度信息',()=>{
  const acct={ready:true,windows:[{minutes:300,remaining:12},{minutes:10080,remaining:1}]}
  assert.throws(()=>guardAccount(acct,12))
  guardAccount(acct,10)
  acct.windows[1].remaining=0
  assert.throws(()=>guardAccount(acct,1))
  assert.throws(()=>guardAccount({ready:true,windows:[]},12))
  assert.throws(()=>guardAccount({ready:false,windows:[]},0))
})
test('Codex 只提取公开交付和使用量',()=>{
  const out={}
  for(const e of [{type:'item.completed',item:{type:'reasoning',text:'hidden'}},{type:'item.completed',item:{type:'agent_message',text:'可见'}},{type:'turn.completed',usage:{input_tokens:23,output_tokens:56}}])parseEvent(out,e)
  assert.deepEqual(out,{text:'可见',usage:{input:23,output:56}})
  assert.throws(()=>execCodex({signal:AbortSignal.abort()}))
})
test('三家 API 请求与返回格式，禁止把密钥拼入 URL 或返回错误',async ()=>{
  for(const provider of ['gemini','deepseek','claude']){
    const key='test-fake-only'
    const request=providerRequest(provider,'model','消息',key)
    assert.doesNotMatch(request.url,/test-fake/)
    assert.ok(Object.values(request.headers).some(v=>v.includes(key)))
    assert.match(JSON.stringify(request.body),/消息/)
    const r=await callCloud({provider,model:'model',prompt:'消息',key},async(url,opts)=>{
      assert.equal(opts.redirect,'error')
      return Response.json({content:[{type:'text',text:'ok'}],candidates:[{content:{parts:[{thought:true,text:'xyz'},{text:'ok'}]}}],choices:[{message:{content:'ok'}}]})
    })
    assert.equal(r.text,'ok')
  }
  assert.equal(parseReply('claude',{content:[{type:'text',text:'截断'}],stop_reason:'max_tokens'}).truncated,true)
  await assert.rejects(()=>callCloud({provider:'claude',model:'k'},async()=>new Response('sensitive',{status:401})),/密钥无效/)
})
test('临时 Key 不写入状态，主动移除后不可取回',async ctx=>{
  const s=setup(ctx)
  const ring=new Keyring(s.studio.db)
  await ring.set('claude','sample-test-key',false)
  assert.equal(await ring.get('claude'),'sample-test-key')
  assert.ok(!JSON.stringify(s.studio.snapshot()).includes('sample-test-key'))
  assert.equal(s.studio.db.prepare('select count(*) as n from credentials').get().n,0)
  await ring.set('claude',null)
  await assert.rejects(()=>ring.get('claude'))
})
test('Windows DPAPI 虚拟值加解密往返',{skip:process.platform!=='win32'},async()=>{
  const plain='agentstudio-example-key'
  const out=await protect(plain)
  assert.notEqual(out,plain)
  assert.equal(await protect(out,false),plain)
})

