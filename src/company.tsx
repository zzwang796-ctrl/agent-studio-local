import React,{useEffect,useState} from 'react'
import {ArrowRight,Check,ChevronRight,CircleAlert,Pause,Play,Plus,SlidersHorizontal,UsersRound} from 'lucide-react'
import {needsKey,Avatar,BusyButton,Icon,Select,StatusIcon,active,blockers,current,member,name,request,sources,messageOf,useApp,type Project,type Member,type DialogState} from './core'
import {Segments} from './motion'
import {suggest,profiles,available,namedProviders} from './capabilities'
import {roundScope,startRound} from './start'
import {StarterFiles,type Attachment} from './editions'
import {Form,ErrorBox} from './forms'

function pending(p:Project){return active(p).filter(t=>t.depends&&['todo','paused'].includes(t.status)&&!blockers(p,t).length)}
export function CommandBar(){
  const {p,data,show,act,select,confirmRuns}=useApp()
  const batch=data.batches.find(x=>x.pid===p.id)
  const tasks=active(p).filter(t=>t.depends)
  const ready=pending(p),open=tasks.filter(t=>t.status==='review')
  const round=roundScope(ready)
  const steps=round.flatMap(t=>t.steps.slice(t.index))
  const paid=!p.demo&&steps.some(s=>needsKey(member(p,s.agent)!.provider))
  const scope=round.map(t=>t.code+' '+t.title).join('、')+' · 最多 '+steps.length+' 次'
  const problem=tasks.find(t=>t.status==='waiting'||t.status==='error')
  const running=tasks.filter(t=>t.status==='working')
  const passed=tasks.filter(t=>['review','done'].includes(t.status)).length
  const lead=member(p,p.company!.lead)!
  const finished=tasks.length>0&&passed===tasks.length
  const mode=batch?.mode==='auto'?'自动推进':'分轮执行'
  const label=tasks.length===0?'暂无子任务':batch?mode+' · '+batch.used+'/'+batch.limit+' 次':problem?problem.code+' 需要处理':running.length?'正在单独执行':passed===tasks.length?open.length?'主管已通过 · '+open.length+' 项待验收':'全部验收完成':ready.length+' 项可开始 · '+passed+'/'+tasks.length+' 已审核'
  return <div className={'command-bar line'+(batch?' live':'')}>
    <button className="line show-org" onClick={()=>show({type:'org'})} title="查看组织架构与分工">
      <Avatar person={lead} size={24}/><b>{lead.name}</b><span>主管</span><span className="team-size line"><UsersRound size={14}/>{p.members.length}</span>
    </button>
    <div className="grow"/>
    <button className="line dispatch-label" title={p.company!.last||label} onClick={()=>problem&&!batch?select(problem.id):show({type:'org'})}>
      {batch?<i className="live-dot"/>:problem?<CircleAlert size={14}/>:passed===tasks.length?<Check size={15}/>:null}
      <span key={label}>{label}</span></button>
    {batch?<BusyButton className="secondary" run={()=>act({type:'pauseDispatch'})}><Pause size={14}/>暂停全部</BusyButton>:
      ready.length&&!running.length?confirmRuns?<button className="primary" onClick={()=>show({type:'dispatch'})}><Play size={13}/>{p.company!.calls?'继续调度':'开始执行'}</button>:
      <div className="round-start line">
        <Icon title="调度设置" onClick={()=>show({type:'dispatch'})}><SlidersHorizontal/></Icon>
        <BusyButton className="primary" title={scope} run={()=>startRound(act,data.revision,round,p.demo)}><Play size={13}/>执行本轮 · {round.length} 项</BusyButton>
        {paid&&<small className="run-cost">含 API，可能收费 · 上限 {steps.length} 次</small>}
      </div>:
      <button className="secondary" onClick={()=>open.length||finished?show({type:'handover'}):problem?select(problem.id):show({type:'org'})}>{open.length||finished?'查看交付':problem?'查看问题':'查看团队'}<ChevronRight size={14}/></button>}
  </div>
}
export function Organization(){
  const {p,show,select}=useApp()
  const lead=member(p,p.company?.lead||'')||p.members[0]
  const staff=p.members.filter(m=>m!==lead)
  const tasks=active(p)
  function employee(m:Member){
    const work=tasks.filter(t=>t.steps.some(s=>s.agent===m.id))
    const running=work.filter(t=>t.status==='working'&&current(t)===m.id)
    return <button className="line employee" key={m.id} onClick={()=>show({type:'member',id:m.id})}>
      <Avatar person={m} size={29}/><span className="grow"><b>{m.name}</b><small>{m.role} · {sources[m.provider].name}</small></span>
      {running.length?<i className="live-dot"/>:<small>{work.length} 项</small>}<ChevronRight size={13}/>
    </button>
  }
  return <div className="form-body organization">
    <div className="line"><h2 className="grow">{p.name}</h2><button className="plain" onClick={()=>show({type:'member'})}><Plus size={14}/>添加成员</button></div>
    {p.company&&<><p className="team-goal">{p.company.goal}</p><small>{p.company.summary}</small></>}
    <div className="organization-tree">
      {employee(lead)}
      {!!staff.length&&<div className="reports">{staff.map((m,i)=><div key={m.id} style={{animationDelay:i*60+'ms'}}>{employee(m)}</div>)}</div>}
    </div>
    {p.company&&<div className="hint"><b>{p.company.last||'待授权调度'}</b><p>{p.demo?'本机演练':'团队任务'}已处理 {p.company.calls} 次请求，包含失败记录。</p></div>}
    <h4>任务与依赖</h4>
    <div className="org-tasks">{tasks.map(t=>{
      const deps=t.depends?.map(k=>p.tasks.find(x=>x.id===k)?.code)||[]
      return <button className="line" key={t.id} onClick={()=>{show(null);select(t.id)}}>
        <StatusIcon t={t} text={false}/><small>{t.code}</small>
        <span className="grow">{t.title}{deps.length>0&&<small>依赖 {deps.join('、')}</small>}</span>
        <small>{name(p,t.steps[0].agent)}</small><ChevronRight size={14}/></button>
    })}</div>
  </div>
}
type Schedule={tasks:string[],actors:Member[],base:number,max:number,stamp:string,ready:number}
export function DispatchForm({close,d}:{close:()=>void,d:DialogState}){
  const {p,data,act,report}=useApp()
  const [mode,setMode]=useState<'auto'|'round'>(d.auto?'auto':'round'),[concurrent,set]=useState(p.demo?2:1)
  const [plan,update]=useState<Schedule>(),[limit,setLimit]=useState(1),[error,fail]=useState('')
  useEffect(()=>{
    let live=true
    fail('');update(undefined)
    request({type:'dispatchPreview',projectId:p.id,mode,resumeId:d.id}).then(s=>{
      if(live){update(s);setLimit(d.auto?s.max:mode==='round'?s.base:Math.min(s.max,Math.max(8,s.base+2),16))}
    }).catch(e=>{if(live)fail(messageOf(e))})
    return()=>{live=false}
  },[mode,p.id,d.id,d.auto])
  const paid=plan?.actors.filter(m=>needsKey(m.provider))||[]
  const missing=!p.demo&&(paid.some(m=>!data.keys[m.provider])||plan?.actors.some(m=>m.provider==='antigravity'&&!data.antigravity.installed))
  const submit=async()=>{
    await act({type:'dispatch',confirm:true,concurrency:concurrent,resumeId:d.id,mode,limit,stamp:plan?.stamp})
    close();report(p.demo?'已开始本机演练':'主管已接手，本次最多调用 '+limit+' 次')
  }
  return <Form ok={p.demo?'开始演练':'确认执行 · 上限 '+limit+' 次'} submit={submit} disabled={!plan||missing||limit<1||limit>plan.max} cancel={close}>
    <div className="line"><b>{p.name}</b><div className="grow"/><Segments label="调度方式" value={mode} className="toggle">
      <button type="button" disabled={d.auto} aria-pressed={mode==='round'} onClick={()=>setMode('round')}>分轮执行</button>
      <button type="button" aria-pressed={mode==='auto'} onClick={()=>setMode('auto')}>自动推进</button>
    </Segments></div>
    <p className="muted">{mode==='round'?'只安排当前可开始的前两项，交主管审核后暂停。':'上游通过后继续派发。本次每项最多自动返工一次，超出后暂停。'}需要逐步控制时，可点便签中的单项运行。</p>
    <ErrorBox text={error}/>
    {plan&&<>
      <div className="dispatch-tasks">{plan.tasks.map(k=>{
        const t=p.tasks.find(t=>t.id===k)!
        const waiting=blockers(p,t)
        return <div key={k} className="line">
          <small>{t.code}</small><span className="grow">{t.title}{!!waiting.length&&<small>等待 {waiting.map(x=>x.code).join('、')}</small>}</span>
          <span>{name(p,current(t))}</span>{!t.index&&<><ArrowRight size={13}/><span>主管</span></>}
        </div>
      })}</div>
      <div className="line dispatch-settings">
        <label>同时工作<Select value={concurrent} onChange={e=>set(+e.target.value)}><option value={1}>1 人</option><option value={2}>最多 2 人</option></Select></label>
        <label>本次调用上限<Select value={limit} onChange={e=>setLimit(+e.target.value)}>{Array.from({length:plan.max},(_,i)=><option value={i+1} key={i}>{i+1} 次{i+1===plan.base?'（不含返工）':''}</option>)}</Select></label>
      </div>
      <div className="actors-line">{plan.actors.map(a=><div key={a.id} className="line"><Avatar person={a} size={20}/><span>{a.name}</span><small>{p.demo?'本机演练':a.model||'Codex CLI 默认'}</small></div>)}</div>
      <div className="hint">{p.demo?'本机演练使用预设内容，不连接模型，不消耗订阅或 API 额度。':<>
        <b>本次最多发起 {limit} 次模型请求</b>
        <p>会向对应模型发送目标、本项要求和近期消息、所附文件及依赖项的交付。审核与返工都计入上限。{paid.length?'外部 API 可能收费。':''}</p>
        {plan.actors.some(a=>a.provider==='antigravity')&&<p>反重力每次运行前检查方案额度，不使用额外积分。</p>}
        {plan.actors.some(a=>a.provider==='codex')&&<p>每次使用 Codex 前检查五小时保留线 {data.reserve}%。并发时余量可能变化，按次限制无法锁定实际消耗。</p>}
        {missing&&<p className="danger">有成员尚未连接，请先配置模型连接。</p>}
      </>}</div>
    </>}
  </Form>
}


export function QuickTask({d,close}:{d:DialogState,close:()=>void}){
  const {act,p,select,show,report,data}=useApp()
  const [brief,set]=useState(d.text||'')
  const [checking,setChecking]=useState(!p.demo)
  const [checkFailed,setCheckFailed]=useState(false)
  useEffect(()=>{
    if(p.demo)return
    let active=true
    const checks=[]
    const providers=new Set(p.members.map(m=>m.provider))
    if(providers.has('codex')&&!data.account)checks.push(act({type:'connection'}))
    if(providers.has('antigravity')&&data.antigravity.installed&&!data.antigravity.at)
      checks.push(act({type:'gravityConnection'}))
    Promise.all(checks).catch(error=>{
      if(active){setCheckFailed(true);report(messageOf(error))}
    }).finally(()=>{if(active)setChecking(false)})
    return ()=>{active=false}
  },[p.id])
  const candidates=p.members.filter(m=>p.demo||available(m.provider,data,!!data.keys[m.provider]))
  const [manual,assign]=useState(d.mid||'')
  const recommended=suggest(brief,candidates)
  const lead=p.company?.lead||p.members[0].id
  const fallback=candidates.find(m=>m.id===lead)
  const automatic=checking||checkFailed?undefined:recommended?.member||(namedProviders(brief).length?undefined:fallback)
  const owner=manual||automatic?.id||''
  const [chapterId,chapter]=useState(d.chapterId||p.chapters[0].id)
  const [deps,depend]=useState<string[]>([])
  const [sourceId,source]=useState(d.sourceId||'')
  const [sourceHead,head]=useState(p.tasks.find(t=>t.id===d.sourceId)?.head)
  const [files,attach]=useState<Attachment[]>([])
  const list=active(p).filter(t=>t.depends)
  const submit=async()=>{
    const title=brief.trim().split('\n')[0].slice(0,80)
    const r=await act({type:'create',title,brief,steps:[{agent:owner}],owner,chapterId,depends:deps,fileMode:true,files,sourceId,sourceHead})
    close();select(r.taskId);report(p.company?'已加入主管调度队列':'已添加子任务')
  }
  return <Form ok="添加子任务" submit={submit} disabled={!brief.trim()||!owner} cancel={close}>
    <label>任务要求<textarea data-focus rows={3} value={brief} onChange={e=>set(e.target.value)} maxLength={16000} placeholder="第一行作为标题，可换行补充要求。"/></label>
    <div className="dispatch-settings line">
      <label>章节<Select value={chapterId} onChange={e=>chapter(e.target.value)}>{p.chapters.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</Select></label>
      <label>交给<Select value={manual} onChange={e=>assign(e.target.value)}>
        <option value="">按专长分配{automatic?' · '+automatic.name:''}</option>
        {p.members.map(m=><option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}
      </Select></label>
    </div>
    {owner?<small className="skill-pick" role="status">{manual?'手动指定':recommended?'匹配「'+recommended.reason+'」':'默认负责人'} · {name(p,owner)} · {profiles[member(p,owner)!.provider].focus}</small>:
      <small role="status">{checking?'正在检查可用成员…':'请选择负责人，或在模型与设置中检查连接。'}</small>}
    {p.company&&<small>由 {name(p,p.company.lead)} 统一调度并审核。</small>}
    {!!list.length&&<details className="quick-deps"><summary>等待其他任务交付{deps.length?' · '+deps.length+' 项':'（可选）'}</summary>
      {list.map(t=><label key={t.id} className="line"><input type="checkbox" checked={deps.includes(t.id)} disabled={!deps.includes(t.id)&&deps.length>=11} onChange={e=>depend(e.target.checked?[...deps,t.id]:deps.filter(k=>k!==t.id))}/><span>{t.code} · {t.title}</span></label>)}
    </details>}
    <details className="quick-deps" open={!!d.sourceId||undefined}><summary>起始文件{files.length?' · '+files.length+' 个':sourceId?' · 已沿用文件':'（可选）'}</summary>
      <StarterFiles files={files} setFiles={attach} sourceId={sourceId} setSource={id=>{source(id);head(p.tasks.find(t=>t.id===id)?.head)}}/>
    </details>
    {!p.company&&<button type="button" className="plain" onClick={()=>show({...d,id:'advanced',text:brief,mid:owner,chapterId,sourceId,files})}>自定义交接步骤与交付方式<ChevronRight size={14}/></button>}
  </Form>
}
export function Handover(){
  const {p,show,select,act,report}=useApp()
  const rows=active(p).filter(t=>t.depends&&['review','done'].includes(t.status))
  const incoming=new Set(rows.flatMap(t=>t.depends||[]))
  const pending=rows.filter(t=>t.status==='review')
  return <div className="form-body signoff">
    <div className="line"><h2 className="grow">{p.name}</h2><small>{pending.length?pending.length+' 项待验收':'已全部验收'}</small></div>
    {rows.slice().sort((a,b)=>Number(incoming.has(a.id))-Number(incoming.has(b.id))).map(t=>{
      const review=p.messages.find(m=>m.id===t.steps[1]?.output)
      const sent=t.head||t.steps[0].output
      return <section key={t.id}>
        <div className="line"><StatusIcon t={t} text={false}/><b className="grow">{t.title}</b><small>{t.code}</small></div>
        <p>{review?.text}</p>
        <div className="line">
          <button className="plain" onClick={()=>{show(null);select(t.id)}}>任务对话</button><div className="grow"/>
          {sent&&<button className="secondary" onClick={()=>show({type:'preview',id:sent})}>预览{t.head?'文件':'交付'}</button>}
          {t.status==='review'?<BusyButton className="primary" run={async()=>{await act({type:'accept',taskId:t.id});report(t.code+' 已验收')}}><Check size={14}/>验收</BusyButton>:<small>已验收</small>}
        </div>
      </section>
    })}
  </div>
}

