import test from 'node:test'
import assert from 'node:assert/strict'
import {Studio} from '../studio.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
test('归档独立保存，重启后恢复不丢任务和消息',ctx=>{
  const dir=mkdtempSync(join(tmpdir(),'archive-project-'))
  const db=join(dir,'qa.sqlite')
  let s=new Studio(db)
  ctx.after(()=>{s.close();rmSync(dir,{recursive:true,force:true})})
  const {projectId}=s.change({type:'newProject',name:'备用',prefix:'TT'})
  const opt={type:'archiveProject',projectId:'demo',archived:true}
  const before=structuredClone(s.project('demo'))
  assert.throws(()=>s.change({...opt,archived:'true'}))
  s.change(opt)
  s.close()
  s=new Studio(db)
  assert.equal(s.project('demo').archived,true)
  s.change({type:'rename',projectId,name:'另一个项目'})
  assert.equal(s.project(projectId).name,'另一个项目')
  s.change({...opt,archived:false})
  assert.deepEqual(s.project('demo'),before)
})
test('有运行中的聊天时拒绝归档',ctx=>{
  const s=new Studio(':memory:',async()=>({text:'ok'}))
  ctx.after(()=>s.close())
  const projectId='demo'
  s.change({type:'teamChat',projectId,text:'测试',to:'all'})
  assert.throws(()=>s.change({type:'archiveProject',projectId,archived:true}),/聊天结束/)
  assert.ok(!s.project(projectId).archived)
})
