import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {Studio} from '../studio.mjs'
import {agentFor} from '../company.mjs'
import {samplePlan} from '../samples.mjs'
import {adapter} from '../providers.mjs'
import {parseUsage,createAntigravity} from '../antigravity.mjs'

const quota=(fraction=1)=>({status:'SUCCESS',command:{name:'usage',data:{groups:[{name:'Gemini Models',buckets:[{id:'gemini-weekly',window:'weekly',remaining_fraction:fraction,reset_time:'2026-12-28T16:24:00Z'}]}]}}})
test('只接受 CLI 的 Gemini 周额度，缺失、空白和越界均拒绝',()=>{
  assert.equal(parseUsage(quota(.42)).remaining,42)
  assert.equal(parseUsage(quota(0)).remaining,0)
  for(const x of [null,{},quota(-1),quota(null),quota(1.1)])assert.throws(()=>parseUsage(x),/额度/)
  const foreign=quota()
  foreign.command.data.groups[0].buckets[0].id='other-weekly'
  assert.throws(()=>parseUsage(foreign),/额度/)
})
test('Google 拒绝当前地区时显示明确提示，禁止生成并隐藏账号信息',async()=>{
  const calls=[]
  const cli=createAntigravity({binary:process.execPath,run:(file,args,config)=>{
    calls.push(args[0])
    return spawn(file,['-e',"console.error('PERMISSION_DENIED (code 403): not currently available in your location. private-value');process.exitCode=1"],config)
  }})
  await assert.rejects(cli.generate({...opts,model:agent.model}),e=>/地区/.test(e.message)&&!e.message.includes('private-value'))
  assert.deepEqual(calls,['usage'])
})
const agent={provider:'antigravity',model:'gemini-4-hydrogen-low'}
const opts={agent,prompt:'中文测试\n/usage',signal:AbortSignal.timeout(30000)}
function mock(fraction,output) {
  const calls=[]
  const cli=createAntigravity({binary:process.execPath,run:(file,args,config)=>{
    calls.push(args)
    assert.equal(config.shell,false)
    assert.ok(!args.join('').includes('中文测试'))
    assert.ok(!config.env.GEMINI_API_KEY)
    const script=args[0]==='usage'?'console.log('+JSON.stringify(JSON.stringify(quota(fraction)))+')':output
    return spawn(file,['-e',script],config)
  }})
  return {calls,cli,generate:adapter({antigravity:cli,keyring:{get:()=>assert.fail('不允许回退 API')}})}
}
test('通过 stdin 提交单次任务，只显示最终交付，不泄露过程，单次禁用积分、工具和斜杠命令',async()=>{
  const {calls,generate}=mock(.7,`let s='';process.stdin.setEncoding('utf8');process.stdin.on('data',v=>s+=v);process.stdin.on('end',()=>{
    console.log(JSON.stringify({event:'step_update',step:{text:'private'}}))
    console.log(JSON.stringify({event:'result',result:{status:'SUCCESS',response:JSON.parse(s).message.content,usage:{input_tokens:2,output_tokens:3}}}))
  })`)
  const result=await generate(opts)
  assert.equal(result.text,opts.prompt)
  assert.equal(result.usage.output,3)
  assert.equal(calls.length,2)
  const args=calls[1],settings=JSON.parse(args[args.indexOf('--settings')+1])
  assert.equal(settings.useG1Credits,false)
  assert.ok(settings.permissions.deny.includes('command(*)'))
  assert.ok(args.includes('--disable-slash-commands'))
  assert.ok(!args.includes('--dangerously-skip-permissions'))
})
test('用尽额度、未授权模型、命令失败或取消时不重试、不调用密钥',async()=>{
  const a=mock(0)
  await assert.rejects(a.generate(opts),/额度/)
  assert.equal(a.calls.length,1)
  await assert.rejects(a.generate({...opts,agent:{...agent,model:'custom-paid'}}),/模型/)
  const b=mock(1,`process.stdin.resume();console.log(JSON.stringify({event:'result',result:{status:'ERROR',error:'quota private-value'}}))`)
  await assert.rejects(b.generate(opts),e=>/额度/.test(e.message)&&!e.message.includes('private-value'))
  assert.equal(b.calls.length,2)
  await assert.rejects(b.generate({...opts,signal:AbortSignal.abort()}),e=>e.name==='AbortError')
  assert.equal(b.calls.length,2)
})
test('反重力私聊与 Gemini API 隔离，可以单独担任主管及团队成员',async ctx=>{
  const lead=agentFor('antigravity')
  assert.equal(lead.model,agent.model)
  const plan=JSON.parse(samplePlan({goal:'一份报告',agent:lead}))
  for(const m of plan.people)m.provider='antigravity'
  const calls=[]
  const s=new Studio(':memory:',async({agent})=>{
    assert.equal(agent.provider,'antigravity')
    calls.push(agent.id)
    const content=calls.length<=2?plan:agent.id==='lead'?{verdict:'approve',text:'通过'}:{text:'小结',files:[{path:'工作.md',content:'测试'}]}
    return {text:JSON.stringify(content)}
  })
  ctx.after(()=>s.close())
  s.hasKey=()=>false
  s.antigravity={installed:true,ready:true,remaining:80}
  const body={demo:false,provider:'antigravity',confirm:true}
  s.change({...body,type:'direct',text:'测试'})
  await s.inbox.jobs.get('live:antigravity').finished
  assert.equal(s.inbox.thread(body).messages.length,2)
  assert.equal(s.inbox.thread({...body,provider:'gemini'}).messages.length,0)
  const {draftId}=s.change({...body,type:'draft',goal:'一份报告'})
  await s.inbox.jobs.get('live:antigravity').finished
  assert.deepEqual(s.inbox.get(draftId).allowed,['antigravity'])
  const p=s.project(s.change({type:'establish',draftId}).projectId)
  assert.ok(p.members.length>1&&p.members.every(m=>m.provider==='antigravity'))
  assert.equal(calls.length,2)
  const args={type:'dispatch',projectId:p.id,mode:'auto',concurrency:2}
  const {max,stamp}=s.dispatch.preview(args)
  assert.throws(()=>s.change({...args,limit:max,stamp}),/确认/)
  s.change({...args,limit:max,stamp,confirm:true})
  for(let i=0;i<60&&s.busy;i++)await new Promise(resolve=>setImmediate(resolve))
  assert.equal(s.busy,false)
  assert.equal(s.project(p.id).tasks[2].status,'review')
  assert.deepEqual(calls.slice(2),['role-outline','role-editor','lead','lead','role-editor','lead'])
})
