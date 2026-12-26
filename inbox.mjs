import {id,field,check,Problem,providers,say} from './domain.mjs'
import {available} from './src/capabilities.ts'
import {agentFor,conversationPrompt,planningPrompt,validatePlan,assemble} from './company.mjs'
import {mergeFiles} from './revisions.mjs'
import {samplePlan,sampleReply} from './samples.mjs'

function scope(b){
  check(Object.hasOwn(providers,b.provider)&&typeof b.demo==='boolean','请选择 Agent 和会话模式')
  return (b.demo?'demo:':'live:')+b.provider
}
const REQUEST_TIMEOUT=180000
const message=e=>e instanceof Problem?e.message:'连接失败，请检查本机登录、密钥与服务状态。'
export class Inbox{
  jobs=new Map()
  constructor(studio){
    this.studio=studio
    this.db=studio.db
    this.db.exec('CREATE TABLE IF NOT EXISTS private_messages (id TEXT PRIMARY KEY, scope TEXT NOT NULL, entry TEXT NOT NULL); CREATE INDEX IF NOT EXISTS by_scope ON private_messages(scope); CREATE TABLE IF NOT EXISTS briefs (id TEXT PRIMARY KEY, state TEXT NOT NULL)')
    // A restart never grants a fresh request.
    for(const row of this.db.prepare('SELECT state FROM briefs').all()){
      const draft=JSON.parse(row.state)
      if(draft.status==='planning')this.store({...draft,status:'error',error:'上次组队中断，请检查后再试。'})
    }
    for(const {scope:key} of this.db.prepare('SELECT DISTINCT scope FROM private_messages').all()){
      if(this.recent(key,1).at(-1)?.from==='me')this.add(key,'system','上次会话中断，请重新发送。')
    }
  }
  snapshot(){
    const proposals=this.db.prepare('SELECT state FROM briefs ORDER BY rowid DESC').all().map(row=>{
      const {id,agent,goal,demo,status,at,plan}=JSON.parse(row.state)
      return {id,agent,goal:goal.slice(0,64),demo,status,at,name:plan?.name}
    })
    const threads=Object.fromEntries(this.db.prepare('SELECT scope,MAX(rowid) AS version FROM private_messages GROUP BY scope').all().map(x=>[x.scope,x.version]))
    return {proposals,threads,requests:[...this.jobs.values()].map(({key,id,phase,draftId,start})=>({key,id,phase,draftId,start,deadline:start+REQUEST_TIMEOUT}))}
  }
  store(d){
    this.db.prepare('INSERT INTO briefs VALUES(?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state').run(d.id,JSON.stringify(d))
  }
  get(id){
    const row=this.db.prepare('SELECT state FROM briefs WHERE id=?').get(id)
    check(row,'方案已处理或不存在，请刷新',404)
    return JSON.parse(row.state)
  }
  view(id){
    return {draft:this.get(id)}
  }
  recent(key,n=60,before){
    const rows=this.db.prepare('SELECT entry FROM private_messages WHERE scope=? AND rowid < COALESCE((SELECT rowid FROM private_messages WHERE scope=? AND id=?),9223372036854775807) ORDER BY rowid DESC LIMIT ?').all(key,key,before||null,n)
    return rows.reverse().map(r=>JSON.parse(r.entry))
  }
  thread(b){
    const key=scope(b),rows=this.recent(key,61,b.before)
    return {messages:rows.slice(-60),more:rows.length>60}
  }
  excerpt(key,n){
    const rows=this.recent(key,n)
    const after=rows.findLastIndex(m=>m.kind==='reset')
    return rows.slice(after+1).filter(m=>m.from!=='system').map(m=>({from:m.from,text:m.text.slice(0,2000)}))
  }
  add(key,from,text,extra={}){
    const m={id:id(),from,text,at:Date.now(),...extra}
    this.db.prepare('INSERT INTO private_messages VALUES(?,?,?)').run(m.id,key,JSON.stringify(m))
    return m.id
  }
  open(b,planning){
    const key=scope(b),demo=b.demo,agent=agentFor(b.provider,b.model)
    const s=this.studio
    check(!this.jobs.has(key),'请等待当前会话结束')
    check(demo||b.confirm===true,'请先确认本次模型请求')
    if(!demo){
      check(!s.realBusy(),'当前有其他真实调用，请稍后重试。')
      s.connected(agent.provider)
    }
    const job={key,id:id(),agent,demo,start:Date.now(),controller:new AbortController()}
    if(planning){
      const goal=field(b.goal,'任务目标',16000)
      const files=mergeFiles({},b.files??[])
      const allowed=Object.keys(providers).filter(k=>demo||k===agent.provider||available(k,s,!!s.hasKey?.(k)))
      if(b.contextHead)check(this.recent(key,1)[0]?.id===b.contextHead,'私聊有新消息，请重新选择引用内容')
      const recent=b.contextHead?this.excerpt(key,6):[]
      const draft={id:id(),goal,agent,files,allowed,contextHead:b.contextHead||undefined,demo,status:'planning',at:Date.now()}
      job.draftId=draft.id
      job.prompt=planningPrompt({...draft,recent})
      if(demo)job.sample=samplePlan(draft)
      this.store(draft)
    }else{
      const text=field(b.text,'消息',8000)
      const recent=this.excerpt(key,12)
      job.prompt=conversationPrompt(agent,recent,text)
      if(demo)job.sample=sampleReply(text,recent,agent)
      this.add(key,'me',text)
    }
    this.jobs.set(key,job)
    s.alert()
    job.finished=this.execute(job)
    return {requestId:job.id,draftId:job.draftId}
  }
  async execute(job){
    const {agent,key,prompt,controller,draftId}=job,s=this.studio
    const timeout=AbortSignal.timeout(REQUEST_TIMEOUT),signal=AbortSignal.any([controller.signal,timeout])
    const progress=phase=>{
      if(this.jobs.get(key)===job&&job.phase!==phase){job.phase=phase;s.alert()}
    }
    try{
      const result=await s.generate({agent,prompt,signal,reserve:s.reserve,demo:job.sample||null,progress})
      signal.throwIfAborted()
      check(result?.text?.trim(),'没有收到回复，请检查模型。')
      if(draftId){
        check(!result.truncated&&result.text.length<=40000,'方案输出不完整，未创建公司。请缩小任务后重试。')
        const draft=this.get(draftId)
        const plan=validatePlan(result.text,draft.allowed,agent,draft.goal)
        this.store({...draft,plan,status:'ready',usage:result.usage})
      }else{
        const short=result.truncated||result.text.length>40000
        this.add(key,agent.provider,result.text.slice(0,40000)+(short?'\n\n[回复不完整]':''),{model:agent.model,usage:result.usage,duration:Date.now()-job.start})
      }
    }catch(e){
      if(controller.signal.aborted)return
      const error=timeout.aborted?'等待超过 3 分钟，已停止。':message(e)
      if(draftId)this.store({...this.get(draftId),status:'error',error})
      else this.add(key,'system',error)
    }finally{
      if(this.jobs.get(key)===job){this.jobs.delete(key);s.alert()}
    }
  }
  cancel(b){
    const job=[...this.jobs.values()].find(x=>x.id===b.requestId)
    check(job,'请求已结束')
    this.jobs.delete(job.key)
    job.controller.abort()
    if(job.draftId)this.store({...this.get(job.draftId),status:'error',error:'组队已停止，未创建公司。'})
    else this.add(job.key,'system','已停止回复。')
    this.studio.alert()
    return {}
  }
  reset(b){
    const key=scope(b)
    check(!this.jobs.has(key),'请等待当前会话结束')
    this.add(key,'system','新话题 · 后续消息不会附带此前对话。',{kind:'reset'})
    this.studio.alert()
    return {}
  }
  dismiss(b){
    check(this.get(b.draftId).status!=='planning','请先停止组队')
    this.db.prepare('DELETE FROM briefs WHERE id=?').run(b.draftId)
    this.studio.alert()
    return {}
  }
  edit(b){
    const draft=this.get(b.draftId)
    check(draft.status==='ready','请等待组队完成')
    check((draft.version||0)===(b.version??0),'分工已经在其他窗口更新，请重新打开。')
    draft.plan=validatePlan(b.plan,draft.allowed,draft.agent)
    draft.version=(draft.version||0)+1
    this.store(draft)
    this.studio.alert()
    return {plan:draft.plan,version:draft.version}
  }
  create(b){
    const s=this.studio,draft=this.get(b.draftId)
    check(draft.status==='ready','请等待组队完成')
    check((draft.version||0)===(b.version??0),'分工已经在其他窗口更新，请重新打开。')
    const plan=validatePlan(b.plan||draft.plan,draft.allowed,draft.agent)
    const p=assemble(draft,plan,s.projects.values())
    s.save(p,d=>{
      if(Object.keys(draft.files).length)for(const t of d.tasks){
        const m=say(d,t,'me','all','已复制本次任务的 '+Object.keys(draft.files).length+' 个起始文件。','import')
        s.book.record(d,t,m,draft.files)
      }
      this.db.prepare('DELETE FROM briefs WHERE id=?').run(draft.id)
    })
    return {projectId:p.id}
  }
  close(){for(const job of this.jobs.values())this.cancel({requestId:job.id})}
}

