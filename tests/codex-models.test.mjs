import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setImmediate as next} from 'node:timers/promises'
import {parseEvent,readCodexModels} from '../codex.mjs'
import {listen} from '../server.mjs'
import {Studio} from '../studio.mjs'

test('Codex 列表只读取可选模型，使用 CLI 模型名、分页去重，不暴露其他字段',async()=>{
  const pages=[
    {data:[{id:'ui-id',model:'test-a',displayName:'测试 A',isDefault:true,secret:'hidden-data'},
      {model:'hidden',hidden:true},{model:'--argument'},{model:'bad name'},{model:'image-only',inputModalities:['image']}],nextCursor:'p2'},
    {data:[{model:'test-a'},{id:'test-b'},{model:'test-c',inputModalities:['text']}],nextCursor:null}
  ]
  const models=await readCodexModels(async(method,p)=>{
    assert.equal(method,'model/list')
    assert.equal(p.includeHidden,false)
    assert.equal(p.modelProvider,'openai')
    assert.equal(p.cursor,pages.length===2?undefined:'p2')
    return pages.shift()
  })
  assert.deepEqual(models,[{id:'test-a',name:'测试 A',recommended:true},{id:'test-b',name:'test-b',recommended:false},{id:'test-c',name:'test-c',recommended:false}])
})
test('空列表和重复游标给出明确错误，不无限请求 CLI',async()=>{
  await assert.rejects(readCodexModels(async()=>({data:[]})),/模型/)
  let count=0
  await assert.rejects(readCodexModels(async()=>{count++;return {data:[{model:'test'}],nextCursor:'repeat'}}),/分页/)
  assert.equal(count,2)
})
test('账号无法使用指定模型时提示重新选择，私聊或任务都能按提示恢复',()=>{
  for(const message of ['The model is not supported for this account','model_not_found','invalid model']){
    const result={}
    parseEvent(result,{type:'turn.failed',error:{message}})
    assert.match(result.error,/重新选择.*跟随 CLI 默认/)
    assert.equal(result.failed,true)
  }
})
test('工作台仅在会话校验后读取模型，同步请求共用查询，失败后可刷新，不调用推理',{timeout:10000},async ctx=>{
  const dir=mkdtempSync(join(tmpdir(),'as-models-'))
  let calls=0,release
  const gate=new Promise(ok=>{release=ok})
  const app=await listen({dir,port:0,loadCodexModels:async cwd=>{
    assert.equal(cwd,join(dir,'codex-work'))
    calls++
    if(calls===1)throw Error('private-test')
    await gate
    return [{id:'test-a',name:'Test',recommended:false}]
  }})
  ctx.after(()=>{release();app.close();rmSync(dir,{recursive:true,force:true})})
  app.studio.generate=()=>assert.fail('不能生成')
  const token=(await (await fetch(app.url)).text()).match(/name="studio" content="([a-f0-9]+)"/)[1]
  const post=async key=>fetch(app.url+'/action',{method:'POST',headers:{'content-type':'application/json','x-studio-session':key},body:JSON.stringify({type:'codexModels'})})
  assert.equal((await post('invalid')).status,403)
  assert.equal(calls,0)
  const fail=await post(token)
  assert.ok(!fail.ok)
  assert.doesNotMatch(await fail.text(),/private-test/)
  let waiting=0
  app.server.on('request',()=>{if(++waiting===2)setImmediate(release)})
  const results=await Promise.all([post(token),post(token)])
  for(const res of results)assert.deepEqual(await res.json(),{models:[{id:'test-a',name:'Test',recommended:false}]})
  assert.equal(calls,2)
  assert.equal(app.studio.busy,false)
})
test('Codex 私聊、主管、方案和公司保留明确选择，成员改模型互不影响',async ctx=>{
  const records=[]
  const plan={name:'试验团队',summary:'测试模型传递',people:['a','b'].map(key=>({key,name:key,role:'执行',provider:'codex',model:'unexpected'})),chapters:[{title:'制作',tasks:['a','b'].map(owner=>({key:owner,title:owner,brief:'完成',owner,depends:[]}))}]}
  const s=new Studio(':memory:',async({agent})=>{
    records.push([agent.id,agent.model])
    return {text:records.length===1?'收到':records.length===2?JSON.stringify(plan):agent.id==='lead'?JSON.stringify({verdict:'approve',text:'好'}):JSON.stringify({text:'文稿',files:[{path:'test.md',content:'示例'}]})}
  })
  ctx.after(()=>s.close())
  const live={demo:false,confirm:true,provider:'codex',model:'test-a'}
  s.change({...live,type:'direct',text:'需求'})
  await s.inbox.jobs.get('live:codex').finished
  assert.equal(s.inbox.thread(live).messages.at(-1).model,'test-a')
  const {draftId}=s.change({...live,type:'draft',goal:'编写示例'})
  await s.inbox.jobs.get('live:codex').finished
  const draft=s.inbox.get(draftId)
  assert.equal(draft.agent.model,'test-a')
  assert.equal(draft.plan.people[0].model,undefined)
  draft.plan.people[0].model='--bad'
  assert.throws(()=>s.change({type:'updateDraft',draftId,plan:draft.plan}),/模型 ID/)
  draft.plan.people[0].model='test-b'
  const {version}=s.change({type:'updateDraft',draftId,plan:draft.plan})
  assert.equal(s.inbox.get(draftId).plan.people[0].model,'test-b')
  const {projectId}=s.change({type:'establish',draftId,version})
  const members=s.project(projectId).members
  assert.deepEqual(members.map(m=>m.model),['test-a','test-b','test-a'])
  s.change({...members[2],type:'member',memberId:members[2].id,projectId,model:'test-c'})
  assert.deepEqual(s.project(projectId).members.map(m=>m.model),['test-a','test-b','test-c'])
  const args={type:'dispatch',projectId,mode:'auto',concurrency:1}
  const {max,stamp}=s.dispatch.preview(args)
  s.change({...args,limit:max,stamp,confirm:true})
  for(let i=0;i<50&&s.busy;i++)await next()
  assert.deepEqual(records.slice(0,2),[['codex','test-a'],['codex','test-a']])
  assert.deepEqual(records.slice(2).sort(),[['lead','test-a'],['lead','test-a'],['role-a','test-b'],['role-b','test-c']])
})
