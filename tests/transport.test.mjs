import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {execCodex} from '../codex.mjs'
import {Studio} from '../studio.mjs'
import {callCloud} from '../providers.mjs'

test('用离线子进程走真实 stdin / JSONL 管道，不写凭据或任务到命令行',async()=>{
  const signal=AbortSignal.timeout(7000)
  const text='你好，中文和双引号 " & $(foo) | shell -v'
  const phases=[]
  const out=await execCodex({prompt:text,signal,model:'test-model',progress:x=>phases.push(x)},args=>{
    assert.ok(args.includes('read-only')&&args.includes('--ephemeral')&&args.includes('--json'))
    assert.equal(args.at(-1),'-')
    assert.deepEqual(args.slice(-3),['--model','test-model','-'])
    assert.ok(!args.join(' ').includes(text))
    return spawn(process.execPath,['-e',[
      "let body='';process.stdin.setEncoding('utf8');process.stdin.on('data',x=>body+=x);",
      "console.log(JSON.stringify({type:'thread.started'}));console.log(JSON.stringify({type:'turn.started'}));",
      "process.stdin.on('end',()=>{console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:body}}));",
      "console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:10,output_tokens:2}}))})"
    ].join('')],{windowsHide:true,stdio:['pipe','pipe','pipe']})
  })
  assert.equal(out.text,text)
  assert.equal(out.usage.output,2)
  assert.deepEqual(phases,['connected','generating','received','finalizing','closed'])
})
test('四成员通过实际适配器转交测试消息，所有模型使用无网络的测试替身',async ctx=>{
  const trail=[]
  const a=new Studio(':memory:',async({agent,prompt,signal})=>{
    if(trail.length)assert.ok(prompt.includes('回执-'+trail.at(-1)))
    trail.push(agent.provider)
    const reply='回执-'+agent.provider
    if(agent.provider==='codex')return execCodex({prompt,signal},()=>spawn(process.execPath,['-e',
      "process.stdin.resume();process.stdin.on('end',()=>console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'回执-codex'}})))"
    ],{windowsHide:true}))
    return callCloud({provider:agent.provider,model:agent.model,prompt,key:'test-key-only',signal},async(url,req)=>{
      assert.ok(JSON.stringify(req.body).includes('团队验收'))
      if(url.includes('googleapis'))return Response.json({candidates:[{content:{parts:[{text:reply}]}}]})
      if(url.includes('anthropic'))return Response.json({content:[{type:'text',text:reply}]})
      if(url.includes('deepseek'))return Response.json({choices:[{message:{content:reply}}]})
      assert.fail('unknown endpoint')
    })
  })
  ctx.after(()=>a.close())
  a.change({type:'newProject',name:'旧版团队',prefix:'OLD',subscription:false})
  const projectId=a.snapshot().projects.find(p=>!p.demo&&!p.subscription).id
  const {taskId}=a.change({type:'create',projectId,steps:['claude','gemini','codex','deepseek'].map(agent=>({agent})),title:'团队验收'})
  const args={projectId,taskId,auto:true,confirm:true}
  a.run({...args,stamp:a.preview(args).stamp})
  await a.jobs.get(taskId).finished
  const p=a.project(projectId)
  assert.equal(p.tasks[0].status,'review')
  assert.deepEqual(trail,['claude','gemini','codex','deepseek'])
  assert.deepEqual(p.messages.filter(m=>m.kind==='handoff').map(m=>[m.from,m.to]),[['claude','gemini'],['gemini','codex'],['codex','deepseek']])
  assert.equal(p.messages.at(-1).text,'回执-deepseek')
})


test('收到完整回合即交付，不因 CLI 后续退出阻塞，也不把中途消息当作最终交付',async()=>{
  const progress=[]
  const out=await execCodex({prompt:'local only',signal:AbortSignal.timeout(3000),progress:p=>progress.push(p)},()=>{
    const child=spawn(process.execPath,['-e',[
      "process.stdin.resume();process.stdin.on('end',()=>{",
      "console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'partial'}}));",
      "console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'complete'}}));",
      "console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:4,output_tokens:2}}));",
      "setTimeout(()=>process.exit(0),12500)})"
    ].join('')],{windowsHide:true})
    return child
  })
  assert.equal(out.text,'complete')
  assert.equal(out.usage.output,2)
  assert.equal(progress.at(-1),'closed')
})
test('取消信号到达时立即停止等待，迟到的消息不能交付',async()=>{
  const abort=new AbortController()
  const result=execCodex({prompt:'local only',signal:abort.signal},()=>{
    const child=spawn(process.execPath,['-e',"process.stdin.resume();setTimeout(()=>{},5000)"],{windowsHide:true})
    return child
  })
  abort.abort()
  await assert.rejects(result,e=>e.name==='AbortError')
})
test('重连状态可见，终止前的片段不会掩盖回合失败，诊断不泄漏网络原文',async()=>{
  const phases=[]
  const task=execCodex({prompt:'local only',signal:AbortSignal.timeout(4000),progress:p=>phases.push(p)},()=>{
    return spawn(process.execPath,['-e',[
      "process.stdin.resume();process.stdin.on('end',()=>{",
      "console.log(JSON.stringify({type:'turn.started'}));",
      "console.log(JSON.stringify({type:'error',message:'Reconnecting... 1/5: connection timed out private-user-data'}));",
      "console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'partial'}}));",
      "console.log(JSON.stringify({type:'turn.failed',error:{message:'stream disconnected before completion private-user-data'}}))})"
    ].join('')],{windowsHide:true})
  })
  await assert.rejects(task,e=>/网络|断开|连接中断/.test(e.message)&&!e.message.includes('private-user-data'))
  assert.ok(phases.includes('reconnecting'))
})

