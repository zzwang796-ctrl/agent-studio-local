import test from 'node:test'
import assert from 'node:assert/strict'
import {profiles,suggest,policy,available} from '../src/capabilities.ts'
import {providers} from '../domain.mjs'
import {agentFor,validatePlan,planningPrompt} from '../company.mjs'
const members=Object.keys(providers).map(provider=>({id:provider,name:provider,role:'成员',provider}))
test('五种接入均有派工参考和边界',()=>{
  assert.deepEqual(Object.keys(profiles).sort(),Object.keys(providers).sort())
  for(const [key,goal] of Object.entries({codex:'修复后端接口',antigravity:'界面动效与布局',claude:'润色产品文档',gemini:'归纳资料并对比',deepseek:'逻辑复核与边界测试'})){
    assert.ok(profiles[key].boundary&&profiles[key].deliver)
    assert.equal(suggest(goal,members)?.member.id,key)
  }
})
test('同模型按岗位区分，无信号、平局和无候选时不指定',()=>{
  const pair=['开发','编辑'].map(role=>({id:role,provider:'codex',role,name:role}))
  assert.equal(suggest('编辑文档',pair).member.id,'编辑')
  assert.equal(suggest('代码',pair),null)
  assert.equal(suggest('build',members),null)
  assert.equal(suggest('UI',[]),null)
  assert.equal(suggest('UI',members.filter(m=>m.provider!=='antigravity')),null)
})
test('专长优先于公司临时岗位，点名和同模型岗位可覆盖默认选择',()=>{
  const team=members.map(m=>({...m,role:m.provider==='gemini'?'后端接口开发':'成员'}))
  assert.equal(suggest('后端接口开发',team)?.member.id,'codex')
  assert.equal(suggest('让 Gemini 负责后端接口开发',team)?.member.id,'gemini')
  assert.equal(suggest('审查后端代码，列出风险',team)?.member.id,'deepseek')
  assert.equal(suggest('编写单元测试',team)?.member.id,'codex')
  assert.equal(suggest('修复登录页布局',team)?.member.id,'antigravity')
})
test('组队时按任务自动分工，手工编辑后的负责人优先',()=>{
  const plan={name:'工作室',summary:'按需交付',people:[],chapters:[{title:'开发',tasks:
    ['制作界面原型','修复数据库接口','整理会议纪要','复核测试用例','撰写需求文档'].map((title,i)=>({
      title,key:'job'+i,owner:'lead',brief:'交付成果',depends:i?['job0']:[]
    }))}]}
  const lead=agentFor('codex'),allowed=Object.keys(providers)
  const result=validatePlan(JSON.stringify(plan),allowed,lead)
  const assignments=result.chapters[0].tasks.map(t=>t.owner==='lead'?lead.provider:result.people.find(m=>m.key===t.owner).provider)
  assert.deepEqual(assignments,['antigravity','codex','gemini','deepseek','claude'])
  assert.deepEqual(result.chapters[0].tasks[1].depends,['job0'])
  assert.equal(validatePlan(JSON.stringify(plan),['codex'],lead).people.length,0)
  result.chapters[0].tasks[0].owner='lead'
  assert.equal(validatePlan(result,allowed,lead).chapters[0].tasks[0].owner,'lead')
})
test('耗尽的额度、订阅保留线和缺失的密钥禁止自动选中',()=>{
  const account={ready:true,windows:[{minutes:300,remaining:10}]}
  assert.equal(available('codex',{account,reserve:10},false),false)
  assert.equal(available('codex',{account,reserve:9},false),true)
  account.windows.push({minutes:10080,remaining:0})
  assert.equal(available('codex',{account},false),false)
  assert.equal(available('antigravity',{antigravity:{installed:true,ready:true,remaining:0}},false),false)
  assert.equal(available('deepseek',{},false),false)
})
test('主管只收到允许使用的服务档案',()=>{
  const prompt=planningPrompt({agent:members[0],allowed:['codex','gemini'],goal:'整理资料',recent:[],files:[]})
  assert.ok(prompt.includes(policy))
  assert.deepEqual(Object.keys(JSON.parse(prompt.split('\n').at(-1)).capabilities),['codex','gemini'])
})
