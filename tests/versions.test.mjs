import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {Studio} from '../studio.mjs'
import {seedDemo,makeProject} from '../domain.mjs'
import {diffLines,mergeFiles,describe,parseDelivery} from '../revisions.mjs'
function setup(ctx,generate){
  const studio=new Studio(':memory:',generate)
  ctx.after(()=>studio.close())
  studio.change({type:'newProject',name:'旧版团队',prefix:'OLD',subscription:true})
  const projectId=studio.snapshot().projects[1].id
  const project=()=>studio.project(projectId)
  const action=(type,b)=>studio.change({type,projectId,...b})
  const create=(options={})=>action('create',{title:'代码任务',fileMode:true,steps:[{agent:'codex'},{agent:'reviewer'}],...options}).taskId
  const run=async(taskId,auto=true)=>{
    const args={taskId,projectId,auto,confirm:true}
    studio.run({...args,stamp:studio.preview(args).stamp})
    await studio.jobs.get(taskId).finished
  }
  return {studio,project,action,create,run}
}
test('章节可以排序和改色，跨章移动保留任务、交接与进度',ctx=>{
  const {project,action,create}=setup(ctx)
  const tid=create(),other=create()
  const chapters=project().chapters
  const {chapterId}=action('chapter',{title:'文稿',color:'sky',position:1})
  assert.equal(project().chapters[1].id,chapterId)
  action('chapter',{chapterId,title:'定稿',color:'rose',position:0})
  assert.equal(project().chapters[0].color,'rose')
  action('moveTask',{taskId:tid,chapterId})
  action('moveTask',{taskId:other,chapterId,beforeId:tid})
  assert.ok(project().tasks[0].order<project().tasks[1].order)
  assert.throws(()=>action('deleteChapter',{chapterId}),/移走/)
  assert.throws(()=>action('moveTask',{taskId:tid,chapterId:'wrong'}))
  for(const taskId of [tid,other])action('moveTask',{taskId,chapterId:chapters[2].id})
  action('deleteChapter',{chapterId})
  assert.equal(project().messages.length,2)
  assert.equal(project().tasks[1].index,0)
  assert.equal(project().chapters.length,3)
})
test('旧数据库升级两次不重复演示版本、不重置进度、不污染真实任务',ctx=>{
  const root=mkdtempSync(join(tmpdir(),'studio-legacy-'))
  ctx.after(()=>rmSync(root,{force:true,recursive:true}))
  const old=seedDemo(),other=makeProject('真实团队','OK')
  const db=new DatabaseSync(join(root,'db'))
  db.exec('CREATE TABLE projects (id TEXT PRIMARY KEY,state TEXT NOT NULL)')
  old.tasks[0].archived=true
  for(const p of [old,other]){
    delete p.chapters
    for(const t of p.tasks)delete t.chapterId
    db.prepare('INSERT INTO projects VALUES(?,?)').run(p.id,JSON.stringify(p))
  }
  db.close()
  let head
  for(let i=0;i<2;i++){
    const s=new Studio(join(root,'db'))
    const p=s.project(old.id)
    assert.equal(p.tasks.length,old.tasks.length)
    assert.deepEqual(p.messages.map(m=>m.id),old.messages.map(m=>m.id))
    assert.ok(p.tasks[0].archived)
    assert.equal(p.tasks[0].versions,2)
    assert.equal(p.tasks[0].chapterId,p.chapters[1].id)
    assert.equal(s.project(other.id).tasks.length,0)
    assert.ok(s.book.inspect(p,p.tasks[0].head).after['styles/orbit.css'].includes('768px'))
    if(head)assert.equal(p.tasks[0].head,head)
    head=p.tasks[0].head
    s.close()
  }
})
test('文件按步传递、大小写和版本隔离、回退后不丢失历史，可导出且不会覆盖同名文件',async ctx=>{
  const calls=[]
  const {studio,project,create,action,run}=setup(ctx,async({prompt})=>{
    calls.push(prompt)
    return {text:JSON.stringify({text:'完成 '+calls.length,files:[{path:'src/main.js',content:'A\n'+calls.length+'\nB'}]})}
  })
  const taskId=create()
  await run(taskId)
  const p=project(),t=p.tasks[0],msg=p.messages.at(-1)
  assert.equal(t.status,'review')
  assert.equal(t.versions,2)
  assert.match(calls[1],/src\/main\.js/)
  assert.ok(calls[1].includes('A\\n1\\nB'))
  assert.doesNotMatch(JSON.stringify(studio.snapshot()),/A\\n1\\nB/)
  assert.deepEqual(msg.revision.files[0].ranges,[{kind:'del',start:2,end:2},{kind:'add',start:2,end:2}])
  const first=msg.revision.parent
  assert.equal(studio.book.inspect(p,t.head).before['src/main.js'],'A\n1\nB')
  assert.throws(()=>studio.book.inspect(studio.project('demo'),first))
  assert.throws(()=>action('restore',{taskId,id:first,head:'stale'}))
  action('restore',{taskId,id:first,head:t.head})
  const restored=project().tasks[0]
  assert.equal(restored.versions,3)
  assert.equal(studio.book.read(project(),restored)['src/main.js'],'A\n1\nB')
  assert.equal(studio.book.read(project(),restored,t.head)['src/main.js'],'A\n2\nB')
  const dir=mkdtempSync(join(tmpdir(),'studio-export-'))
  ctx.after(()=>rmSync(dir,{force:true,recursive:true}))
  const a=studio.book.export(project(),t.head,dir),b=studio.book.export(project(),t.head,dir)
  assert.notEqual(a.path,b.path)
  assert.equal(readFileSync(join(a.path,'src/main.js'),'utf8'),'A\n2\nB')
  assert.throws(()=>create({sourceId:taskId,sourceHead:t.head}),/更新/)
  const fork=create({sourceId:taskId,sourceHead:restored.head})
  const copy=project().tasks.find(t=>t.id===fork)
  assert.equal(copy.versions,1)
  assert.notEqual(copy.head,restored.head)
  assert.deepEqual(studio.book.read(project(),copy),studio.book.read(project(),restored))
})
test('行对比能还原空文本、换行、删除及重复行',()=>{
  const inputs=['','a\n','\n','one\ntwo\none','\n语句\n','one\none\n','a\n\nb','👋🏻']
  for(const a of inputs)for(const b of inputs){
    const rows=diffLines(a,b)
    assert.equal(rows.filter(r=>r.kind!=='add').map(r=>r.text).join('\n'),a)
    assert.equal(rows.filter(r=>r.kind!=='del').map(r=>r.text).join('\n'),b)
  }
  assert.equal(describe({'a.md':'hi'},{}).at(0).action,'del')
  assert.deepEqual(describe({'a.md':'hi'},{'a.md':'hi'}),[])
})
test('不接受目录逃逸、隐藏文件、危险扩展名、重复文件和不完整输出',()=>{
  for(const path of ['../a.md','C:/src/README.md','/file.txt','.\u0000.js','x\\y.md','code.exe','.env','credentials.json','CON.txt','folder/.git/a.js','nUL/abc.js','settings.cmd','x:y.md']){
    assert.throws(()=>mergeFiles({},[{path,content:'abc'}]),path)
  }
  assert.throws(()=>mergeFiles({'one.md':'a'},[{path:'ONE.md',content:'b'}]))
  assert.throws(()=>mergeFiles({},[{path:'a.txt',content:'1'},{path:'a.txt',content:'2'}]))
  assert.throws(()=>mergeFiles({},[{path:'a.txt',content:'\n'.repeat(1500)}]))
  assert.throws(()=>parseDelivery('{"text":"hi"'))
  assert.throws(()=>parseDelivery('{"text":"[需要确认] 继续？","files":[{}]}'))
})
test('不合规的交付不改变任何文件，不会转交下一位，重试有效',async ctx=>{
  let n=0
  const {project,create,run,studio}=setup(ctx,async()=>({text:JSON.stringify({text:'结果',files:++n===1?[{path:'demo.md',content:'discard'},{path:'../../a.md',content:''}]:[]})}))
  const taskId=create({files:[{path:'demo.md',content:'initial'}]})
  const task=()=>project().tasks[0]
  await run(taskId)
  assert.equal(task().status,'error')
  assert.equal(n,1)
  assert.equal(task().versions,1)
  assert.deepEqual(studio.book.read(project(),task()),{'demo.md':'initial'})
  await run(taskId)
  assert.equal(task().status,'review')
  assert.equal(task().versions,1)
  assert.equal(project().messages.at(-1).snapshot,task().head)
})
test('导入失败的建单和不完整的版本写入一起回滚',ctx=>{
  const {studio,project,create}=setup(ctx)
  assert.throws(()=>create({files:[{path:'../x.txt',content:'test'}]}))
  assert.equal(project().tasks.length,0)
  const before=studio.db.prepare('select count(*) as n from revisions').get().n
  studio.db.exec("CREATE TRIGGER stop_save BEFORE INSERT ON projects BEGIN SELECT RAISE(ABORT,'test'); END")
  assert.throws(()=>create({files:[{path:'x.txt',content:'test'}]}))
  assert.equal(studio.db.prepare('select count(*) as n from revisions').get().n,before)
  assert.equal(project().tasks.length,0)
})

test('清单按输入顺序追加子任务，失败时全批回滚，不触发模型',ctx=>{
  const {studio,project,action}=setup(ctx,()=>assert.fail('批量建单不应执行'))
  const steps=[{agent:'codex'},{agent:'reviewer'}]
  const initial=project().chapters.length
  assert.throws(()=>action('chapter',{title:'未保存',color:'mint',titles:['可用','x'.repeat(101)],steps}),/任务名称/)
  assert.equal(project().chapters.length,initial)
  assert.equal(project().tasks.length,0)
  const {chapterId}=action('chapter',{title:'初稿',color:'rose',titles:['一','二','三'],steps})
  action('chapter',{chapterId,title:'初稿',color:'sky',titles:['四'],steps})
  const rows=project().tasks.filter(t=>t.chapterId===chapterId).sort((a,b)=>a.order-b.order)
  assert.deepEqual(rows.map(t=>t.title),['一','二','三','四'])
  assert.ok(rows.every(t=>t.fileMode&&t.index===0&&t.status==='todo'&&t.steps.length===2))
  assert.equal(studio.jobs.size,0)
})

test('交付写入中断后进度可恢复，任务不会卡在运行中',async ctx=>{
  const {project,studio,create,run}=setup(ctx,async()=>({text:JSON.stringify({text:'交付',files:[{path:'test.md',content:'abc'}]})}))
  const taskId=create()
  studio.db.exec("CREATE TRIGGER simulate_failure BEFORE INSERT ON revisions BEGIN SELECT RAISE(ABORT,'test'); END")
  await run(taskId)
  assert.equal(studio.jobs.size,0)
  assert.equal(project().tasks[0].status,'error')
  assert.equal(project().tasks[0].index,0)
  assert.equal(project().tasks[0].head,undefined)
  assert.match(project().messages.at(-1).text,/写入失败/)
  studio.db.exec('DROP TRIGGER simulate_failure')
  await run(taskId)
  assert.equal(project().tasks[0].status,'review')
  assert.equal(project().tasks[0].versions,1)
})

