import test from 'node:test'
import assert from 'node:assert/strict'
import {appendFiles} from '../src/attachments.ts'
import {Studio} from '../studio.mjs'
const page='<link rel="stylesheet" href="styles.css">\n<h1>中文测试</h1>'
test('本地选择和拖放共用的读取流程将 HTML 与 CSS 交给任务，大小写重复、二进制和无效编码不改动已有文件',async ctx=>{
  const selected=[new File([page],'index.html'),new File(['h1 { color: teal }'],'styles.css')]
  const input=await appendFiles([],selected)
  assert.equal(input[0].content,page)
  assert.equal(input[1].path,'styles.css')
  await assert.rejects(appendFiles(input,[new File(['b'],'INDEX.HTML')]),/同名/)
  await assert.rejects(appendFiles(input,[new File(['x\0y'],'bad.txt')]),/UTF-8/)
  await assert.rejects(appendFiles(input,[new File([new Uint8Array([255,255])],'bad.txt')]),TypeError)
  await assert.rejects(appendFiles(input,[new File(['x'.repeat(24001)],'big.md')]),/24000/)
  assert.equal(input.length,2)
  const s=new Studio(':memory:')
  ctx.after(()=>s.close())
  s.change({type:'newProject',name:'旧版团队',prefix:'OLD',subscription:true})
  const p=s.snapshot().projects.find(p=>p.subscription)
  s.change({type:'create',title:'演示网页',projectId:p.id,steps:[{agent:'codex'}],fileMode:true,files:input})
  const project=s.project(p.id)
  const snap=s.book.inspect(project,project.tasks[0].head)
  assert.deepEqual(snap.after,{'index.html':page,'styles.css':'h1 { color: teal }'})
  assert.equal(s.jobs.size,0)
})

