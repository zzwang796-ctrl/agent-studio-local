import test from 'node:test'
import assert from 'node:assert/strict'
import {mentions} from '../src/audience.ts'

const members=[{id:'a',name:'Codex',provider:'codex'},{id:'b',name:'反重力',provider:'antigravity'},{id:'c',name:'复核 小组',provider:'deepseek'}]
const parse=text=>mentions(members,text)
test('只读取开头的点名，兼容中英文、全角、实际成员名和唯一服务名',()=>{
  for(const input of ['@全体 ', '  ＠所有人：', '@ALL，','@全体成员 ','@全部Agent ']){
    assert.deepEqual(parse(input+'大家好'),{prefix:input,ids:['all']})
  }
  assert.deepEqual(parse('@Codex，＠反重力 @codex 帮我看看'),{prefix:'@Codex，＠反重力 @codex ',ids:['a','b']})
  assert.deepEqual(parse('@Antigravity@DEEPSEEK、@Codex: 规则').ids,['b','c','a'])
  assert.deepEqual(parse('@复核 小组 帮我复核').ids,['c'])
  assert.deepEqual(parse('请 @Codex 看看'),{prefix:'',ids:[]})
})
test('不能静默忽略后续的未知名字、混合全体与单人或猜测重复服务身份',()=>{
  for(const input of ['@Codex @外部人 你好','＠全体 @Codex 讨论','@Codex @','@ ']){
    assert.ok(parse(input).error)
  }
  assert.ok(mentions([...members,{id:'d',name:'复查',provider:'deepseek'}],'@deepseek 你好').error)
  assert.ok(mentions([], '@Codex 你好').error)
})
