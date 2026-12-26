import test from 'node:test'
import assert from 'node:assert/strict'
import {geminiChoice,geminiModels,defaultGemini} from '../src/gemini.ts'
import {providerRequest} from '../providers.mjs'
import {agentFor,validatePlan} from '../company.mjs'
test('Gemini 使用明确的模型地址，密钥不在 URL 中',()=>{
  assert.equal(agentFor('gemini').model,defaultGemini)
  assert.equal(geminiChoice('unknown'),defaultGemini)
  for(const {id} of geminiModels){
    const req=providerRequest('gemini',geminiChoice(id),'test','test-key')
    assert.equal(req.url,'https://generativelanguage.googleapis.com/v1beta/models/'+id+':generateContent')
    assert.equal(req.headers['x-goog-api-key'],'test-key')
  }
})
test('Gemini 成员保留用户选择，忽略生成方案中的模型 ID',()=>{
  const agent=agentFor('codex'),allowed=['codex','gemini']
  const person={key:'writer',name:'小文',role:'编辑',provider:'gemini',instructions:'校对',model:'gemini-3.1-flash-lite'}
  const plan={name:'编辑团队',summary:'校对',people:[person],chapters:[{title:'校对',tasks:[{key:'draft',title:'复核',brief:'检查文档',owner:'writer',depends:[]}]}]}
  assert.equal(validatePlan(plan,allowed,agent).people[0].model,person.model)
  assert.equal(validatePlan(JSON.stringify(plan),allowed,agent).people[0].model,undefined)
  person.model='../unsafe'
  assert.throws(()=>validatePlan(plan,allowed,agent),/模型 ID/)
})
