import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {eligibleMembers,check,Problem,say,findTask,findMember,selectedMembers,makeProject,createTask,saveMember,seedDemo,field,complete,stepsFor,proposedPlan,organize,saveChapter,moveTask} from './domain.mjs'
import {RevisionBook,mergeFiles,parseDelivery} from './revisions.mjs'
import {openTeam,stopTeam,decide} from './team.mjs'
import {Inbox} from './inbox.mjs'
import {Dispatch} from './dispatch.mjs'
import {companyTask,transferInputs,blocked,readVerdict,revise,invalidateDownstream} from './company.mjs'
import {demoResponse,seedPreviews} from './samples.mjs'

function hash(value){return createHash('sha256').update(JSON.stringify(value)).digest('base64url')}
const open=['todo','paused','error','waiting']
export class Studio {
  projects=new Map()
  chats=new Map()
  jobs=new Map()
  live=false
  reserve=12
  alert=()=>{}
  account=null
  constructor(file,generate){
    this.generate=generate
    this.db=new DatabaseSync(file)
    this.db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000; CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY, state TEXT NOT NULL); CREATE TABLE IF NOT EXISTS prefs (id INTEGER PRIMARY KEY, reserve INTEGER NOT NULL);')
    this.book=new RevisionBook(this.db)
    this.inbox=new Inbox(this)
    this.dispatch=new Dispatch(this)
    const prefs=this.db.prepare('SELECT reserve FROM prefs WHERE id=1').get()
    if(prefs)this.reserve=prefs.reserve
    for(const {state} of this.db.prepare('SELECT state FROM projects ORDER BY rowid').all()){
      const p=JSON.parse(state)
      let changed=organize(p)||p.demo&&!p.previewSeeded
      for(const m of p.messages){
        if(m.delivery==='sent'){m.delivery='stopped';changed=true}
        if(m.summary?.status==='sent'){m.summary={status:'stopped'};changed=true}
      }
      for(const t of p.tasks)if(t.status==='working'){
        t.status='paused';changed=true
        if(p.company)p.company.last='上次运行中断，已暂停。'
        say(p,t,'system','all','上次运行中断，已暂停。确认后可重试当前步骤。','stopped')
      }
      if(changed)this.save(p)
      else this.projects.set(p.id,p)
    }
    if(!this.projects.size){
      this.save(seedDemo())
    }
  }
  save(p,fn) {
    let result
    this.db.exec('BEGIN IMMEDIATE')
    try{
      seedPreviews(p,this.book)
      result=fn?.(p)
      this.db.prepare('INSERT OR REPLACE INTO projects(rowid,id,state) VALUES((SELECT rowid FROM projects WHERE id=?),?,?)').run(p.id,p.id,JSON.stringify(p))
      this.db.exec('COMMIT')
    }catch(e){this.db.exec('ROLLBACK');throw e}
    this.projects.set(p.id,p)
    this.alert()
    return result||{}
  }
  project(pid) {
    const p=this.projects.get(pid)
    check(p,'项目不存在，请刷新',404)
    return p
  }
  edit(pid,fn){
    return this.save(structuredClone(this.project(pid)),fn)
  }
  get busy(){return !!(this.chats.size||this.jobs.size||this.inbox.jobs.size||this.dispatch.sessions.size)}
  realBusy(){
    return [...this.chats.values(),...this.jobs.values(),...this.inbox.jobs.values(),...this.dispatch.sessions.values()].some(j=>!j.demo)
  }
  connected(provider){
    if(provider==='antigravity')return check(this.antigravity?.installed,'未找到反重力 CLI，请检查模型连接。')
    if(provider!=='codex'&&this.hasKey)check(this.hasKey(provider),'该服务还未配置密钥，请打开模型连接。')
  }
  snapshot(){
    return {chats:[...this.chats.values()].map(({pid,messageId,attempt,mode,phase,phases,start,starts})=>({pid,messageId,attempt,mode,phase,phases,start,starts})),...this.inbox.snapshot(),batches:this.dispatch.snapshot(),projects:[...this.projects.values()],reserve:this.reserve,account:this.account,
      jobs:[...this.jobs.values()].map(j=>({taskId:j.tid,start:j.start,stepStart:j.stepStart,phase:j.phase,auto:j.auto,origin:j.origin,limit:j.limit}))}
  }
  change(b) {
    const {type,projectId:pid,taskId:tid}=b
    switch(type){
      case 'retryChat':
      case 'summarizeChat':
      case 'teamChat':return openTeam(this,b)
      case 'stopChat':return stopTeam(this,pid,b)
      case 'direct':return this.inbox.open(b,false)
      case 'newTopic':return this.inbox.reset(b)
      case 'draft':return this.inbox.open(b,true)
      case 'cancelRequest':return this.inbox.cancel(b)
      case 'dismissDraft':return this.inbox.dismiss(b)
      case 'updateDraft':return this.inbox.edit(b)
      case 'establish':return this.inbox.create(b)
      case 'dispatch':return this.dispatch.start(b)
      case 'pauseDispatch':return this.dispatch.stop(pid)
    }
    if(type==='newProject'){
      const name=field(b.name,'项目名称',32)
      const prefix=field(b.prefix,'项目前缀',6).toUpperCase()
      check(/^[A-Z][A-Z0-9]{1,5}$/.test(prefix),'前缀由 2-6 个英文字母或数字组成，需以字母开头')
      check(![...this.projects.values()].some(p=>p.prefix===prefix||p.name===name),'名称或前缀已存在')
      const p=makeProject(name,prefix,false,b.subscription===true)
      this.save(p)
      return {projectId:p.id}
    }
    if(type==='reserve'){
      check(Number.isInteger(b.value)&&b.value>=0&&b.value<=95,'保留比例应在 0 到 95 之间')
      check(!this.busy,'请等当前运行结束后修改额度保护')
      this.db.prepare('INSERT OR REPLACE INTO prefs VALUES (1,?)').run(b.value)
      this.reserve=b.value
      this.alert()
      return {}
    }
    const batch=this.dispatch.sessions.get(pid)
    if(type==='stop')return batch?this.dispatch.stop(pid):this.stop(pid,tid)
    check(!batch||type==='note','请先暂停公司调度，再调整任务或成员。')
    const anyJob=this.chats.has(pid)||[...this.jobs.values()].some(j=>j.pid===pid)
    return this.edit(pid,p=>{
      if(type==='decideOffer'){
        check(!anyJob,'请等本次运行结束再处理申请')
        return decide(p,b)
      }
      if(type==='archiveProject'){
        check(typeof b.archived==='boolean','请选择归档或恢复')
        check(!anyJob,'请等当前项目的任务和聊天结束后再归档。')
        if(b.archived)p.archived=true
        else delete p.archived
        return
      }
      if(type==='rename'){
        const name=field(b.name,'项目名称',32)
        check(![...this.projects.values()].some(x=>x.name===name&&x.id!==pid),'名称重复')
        p.name=name;return
      }
      if(type==='member'){
        check(!anyJob,'请先暂停当前项目的运行，再编辑成员。')
        saveMember(p,b)
        return
      }
      if(type==='deleteChapter')return saveChapter(p,b)
      if(type==='chapter'){
        const {chapterId}=saveChapter(p,b)
        const rows=b.titles??[]
        check(Array.isArray(rows)&&rows.length<=30,'每次最多添加 30 个子任务')
        const order=Math.max(0,...p.tasks.filter(t=>t.chapterId===chapterId).map(t=>t.order||0))
        for(const [index,title] of rows.entries()){
          const task=p.company?companyTask(p,{title,chapterId,owner:b.steps?.[0]?.agent}):createTask(p,{title,chapterId,fileMode:true,steps:b.steps})
          task.order=order+index+1
        }
        return {chapterId,added:rows.length}
      }
      if(type==='create'){
        const t=p.company&&!b.discussion?companyTask(p,{...b,assigned:false,owner:b.owner??b.steps?.[0]?.agent}):createTask(p,b)
        if(b.files?.length||b.sourceId){
          check(t.fileMode,'请选择文件交付模式')
          let before={}
          if(b.sourceId){
            const source=findTask(p,b.sourceId)
            check(b.sourceHead&&source.head===b.sourceHead,'起始文件有更新，请重新选择')
            before=this.book.read(p,source)
          }
          const files=mergeFiles(before,b.files||[])
          const msg=say(p,t,'me','all','已添加 '+Object.keys(files).length+' 个起始文件','import')
          this.book.record(p,t,msg,files)
        }
        return {taskId:t.id}
      }
      if(type==='note'){
        const t=tid?findTask(p,tid):null
        check(!t?.archived,'任务已归档')
        const group=b.to==='group'?selectedMembers(p,b.targets):null
        const to=group?'group':b.to&&b.to!=='all'?findMember(p,b.to).id:'all'
        const msg=say(p,t,'me',to,field(b.text,'消息',8000),'note',group?{recipients:group.map(a=>a.id)}:{})
        if(batch)batch.reason='收到新留言，已停止派发后续步骤。'
        return {messageId:msg.id}
      }
      const t=findTask(p,tid)
      if(t.depends&&['archive','restore','edit','manual','rework'].includes(type)){
        check(!anyJob,'请先暂停公司中的运行')
        if(type==='manual')check(!blocked(p,t).length&&!t.steps[t.index]?.review,'请先完成依赖项，并由主管进行审核。')
        if(type==='archive'&&b.archived)check(['review','done'].includes(t.status)||!p.tasks.some(x=>x.depends?.includes(t.id)&&!x.archived),'仍有任务依赖这项交付，暂时无法归档。')
        if(type==='rework'||type==='restore')invalidateDownstream(p,t.id)
      }
      if(type==='moveTask')return moveTask(p,t,b)
      check(!this.jobs.has(t.id),'请先暂停运行')
      if(type==='archive'){
        t.archived=b.archived===true
        return
      }
      check(!t.archived,'任务已归档')
      if(type==='restore'){
        const result=this.book.restore(p,t,b)
        if(t.depends&&t.status==='review'){
          delete t.steps[1].output;t.index=1;t.status='paused'
        }
        return result
      }
      if(type==='edit'){
        check(open.includes(t.status),'当前状态不允许修改计划')
        check(t.index===b.index,'进度已变化，请重新编辑')
        const steps=stepsFor(p,b.steps)
        if(t.depends){
          check(!b.autoPlan&&steps.length+t.index===2&&steps.at(-1).agent===p.company.lead,'公司子任务由一位成员执行，并交主管审核。')
          steps.at(-1).review=true
        }
        if(b.autoPlan===true){
          check(!t.discussion&&!t.index&&steps.length===1,'只能在第一步规划任务')
          steps[0].plan=true
        }
        check(steps.length+t.index<=8,'总步骤不能超过 8')
        t.steps=[...t.steps.slice(0,t.index),...steps]
        delete t.proposed
        t.title=field(b.title,'标题',100);t.brief=field(b.brief,'说明',16000,true)
        check(['high','normal','low'].includes(b.priority),'优先级无效')
        t.priority=b.priority
        if(!t.discussion){
          if(b.chapterId&&b.chapterId!==t.chapterId)moveTask(p,t,b)
          if(typeof b.fileMode==='boolean'&&!t.depends)t.fileMode=b.fileMode
        }
        t.status=t.index?'paused':'todo';delete t.error
        say(p,t,'me',steps[0].agent,'已更新任务要求和后续步骤','plan')
        return
      }
      if(type==='manual'){
        check(open.includes(t.status)&&b.index===t.index,'当前步骤已变化')
        check(!t.steps[t.index].plan,'请先编辑任务，改为手动安排步骤。')
        delete t.error
        complete(p,t,field(b.text,'交接内容',20000),{},true);return
      }
      if(type==='accept'){
        check(t.status==='review','尚未到验收阶段')
        t.status='done';say(p,t,'me','all','已验收任务','accepted');return
      }
      if(type==='rework'){
        check(['review','done'].includes(t.status),'当前状态不能打回')
        const n=b.index
        check(Number.isInteger(n)&&n>=0&&n<t.steps.length,'请选择重新执行的步骤')
        t.index=n
        if(t.steps[n].plan)t.steps=t.steps.slice(0,1)
        delete t.proposed
        for(const s of t.steps.slice(n))delete s.output
        t.status='paused'
        say(p,t,'me',t.steps[n].agent,field(b.text,'修改意见',4000),'rework')
        return
      }
      throw new Problem('未知操作')
    })
  }
  preview({projectId:pid,taskId:tid,auto}){
    const p=this.project(pid),t=findTask(p,tid)
    check(!t.archived&&open.includes(t.status)&&!this.jobs.has(tid),'此任务目前不能运行，请刷新。')
    const waiting=blocked(p,t)
    check(!waiting.length,'请先完成上游任务 '+waiting.map(t=>t.code).join('、'))
    const actors=t.steps.slice(t.index,auto===true?undefined:t.index+1).map(s=>findMember(p,s.agent))
    const prompt=this.book.prompt(p,t)
    return {stamp:hash([t,actors,prompt,this.reserve,p.demo]),prompt,actors,demo:p.demo}
  }
  run(b,batch){
    const {projectId:pid,taskId:tid}=b
    check(this.dispatch.sessions.get(pid)===batch,'公司正在调度，请先暂停。')
    const {stamp,actors,demo}=this.preview(b)
    check(stamp===b.stamp,'任务或成员已更新。请关闭确认框后重新检查。',409)
    check(demo||b.confirm===true,'请确认本次模型使用范围')
    if(!demo){
      check(batch||!this.realBusy(),'请先等待或暂停正在运行的模型请求。')
      for(const a of actors)this.connected(a.provider)
    }
    const t=findTask(this.project(pid),tid)
    const job={pid,tid,demo,start:Date.now(),auto:actors.length>1,origin:t.index,limit:actors.length,controller:new AbortController()}
    this.jobs.set(tid,job)
    try{
      this.edit(pid,p=>{
        const task=findTask(p,tid)
        task.status='working';delete task.error;delete task.proposed
        if(p.company)transferInputs(p,task)
        if(!batch)say(p,task,'system',actors[0].id,(demo?'本机演练':'已确认')+' · 本次最多执行 '+actors.length+' 步','started')
      })
    }catch(e){this.jobs.delete(tid);throw e}
    job.finished=this.execute(job).catch(()=>{
      if(job.controller.signal.aborted)return
      this.jobs.delete(tid)
      const p=structuredClone(this.project(pid))
      const t=findTask(p,tid)
      t.status='error'
      t.error='本步写入失败，保留此前版本。请检查磁盘可用空间后重试。'
      say(p,t,'system',t.steps[t.index].agent,t.error,'error',{step:t.index})
      try{this.save(p)}catch{
        this.projects.set(pid,p)
        this.alert()
        console.error('任务写入失败，请检查磁盘可用空间并重新启动。')
      }
    })
    return {taskId:tid}
  }
  stop(pid,tid) {
    const job=this.jobs.get(tid)
    check(job&&job.pid===pid,'任务当前未运行')
    this.jobs.delete(tid)
    job.controller.abort()
    this.edit(pid,p=>{
      const t=findTask(p,tid)
      t.status='paused'
      say(p,t,'system','all','已取消本步，保留此前交付。','stopped')
    })
    return {}
  }
  async execute(job) {
    const {pid,tid,controller}=job
    for(let i=0;i<job.limit;i++){
      if(controller.signal.aborted)return
      const p=this.project(pid),t=findTask(p,tid)
      const agent=findMember(p,t.steps[t.index].agent)
      const since=Date.now()
      job.stepStart=since
      const progress=phase=>{
        if(this.jobs.get(tid)!==job||controller.signal.aborted||job.phase===phase)return
        job.phase=phase
        this.alert()
      }
      const timeout=AbortSignal.timeout(180000)
      const signal=AbortSignal.any([controller.signal,timeout])
      let result,problem,after,verdict
      try{
        result=await this.generate({agent,prompt:this.book.prompt(p,t),signal,reserve:this.reserve,demo:p.demo?demoResponse(p,t):null,progress})
        signal.throwIfAborted()
        check(result?.text?.trim(),'未收到文本结果，请重新运行。')
        if(t.steps[t.index].review&&!result.truncated&&result.text.length<=40000){
          verdict=readVerdict(result.text)
          result={...result,text:verdict.verdict==='ask'?'[需要确认] '+verdict.text:verdict.text}
        }else if(t.fileMode&&!t.steps[t.index].plan&&!result.truncated&&result.text.length<=40000){
          const output=parseDelivery(result.text)
          after=mergeFiles(this.book.read(p,t),output.files)
          result={...result,text:output.text}
        }
      }catch(err){
        problem=timeout.aborted?'本步超过 3 分钟，已停止，请确认后重试。':err instanceof Problem?err.message:'连接失败，请检查网络、密钥和模型服务。'
      }
      if(this.jobs.get(tid)!==job||controller.signal.aborted)return
      let more=false
      this.edit(pid,d=>{
        const task=findTask(d,tid)
        const intervened=d.messages.slice(p.messages.length).some(m=>m.taskId===tid&&m.from==='me')
        task.attempts++
        if(d.company)d.company.calls++
        const meta={model:agent.model||'Codex CLI 默认',provider:agent.provider,duration:Date.now()-since,example:p.demo,usage:result?.usage}
        if(problem){
          task.status='error';task.error=problem
          say(d,task,'system',agent.id,problem,'error',{...meta,step:task.index})
        }else if(result.truncated||result.text.length>40000){
          task.status='waiting'
          say(d,task,agent.id,'me','[输出不完整，已暂停交接]\n'+result.text.slice(0,40000),'question',{...meta,step:task.index})
        }else if(verdict?.verdict==='changes'){
          revise(d,task,verdict.text,meta)
        }else if(task.steps[task.index].plan){
          const plan=proposedPlan(d,result.text,eligibleMembers(d,this),task.title+' '+task.brief)
          if(plan){
            task.steps.push(...plan.steps)
            complete(d,task,plan.text,meta)
            task.proposed=true
            say(d,task,'system','all','规划完成，后续 '+plan.steps.length+' 步待你确认。','plan')
          }else{
            task.status='waiting'
            say(d,task,agent.id,'me','未生成可执行的分工，请检查后重试或改为手动安排。\n\n'+result.text,'question',{...meta,step:task.index})
          }
        }else{
          const msg=complete(d,task,result.text.trim(),meta)
          if(task.depends&&msg.kind==='handoff'&&msg.to===msg.from){
            msg.to='all';msg.label='独立交付'
          }
          if(verdict?.verdict==='approve')msg.label='主管通过'
          if(after&&msg.kind!=='question')this.book.record(d,task,msg,after)
          if(task.head&&task.fileMode)msg.snapshot=task.head
          more=task.status==='paused'&&i+1<job.limit&&!intervened
          if(more)task.status='working'
          if(intervened&&task.status==='paused')say(d,task,'system','all','运行时收到新消息，已暂停自动交接，请检查新要求。','stopped')
        }
        if(!more)this.jobs.delete(tid)
      })
      if(!more)return
    }
  }
  close(){
    for(const j of this.chats.values())j.stop()
    this.inbox.close()
    for(const pid of this.dispatch.sessions.keys())this.dispatch.stop(pid)
    for(const j of [...this.jobs.values()])this.stop(j.pid,j.tid)
    this.db.close()
  }
}

