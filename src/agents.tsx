import {GeminiModel,preferredGemini} from './gemini-model'
import React,{useState,useEffect,useRef,useLayoutEffect} from 'react'
import {ArrowLeft,ArrowRight,ArrowUp,Check,ChevronDown,ChevronRight,ClipboardList,CornerDownRight,FileText,MessageCircle,MessageSquarePlus,Paperclip,Pencil,Settings2,Square} from 'lucide-react'
import {GravityModel,gravityLabel,useApp,Icon,Select,Avatar,BusyButton,CopyBtn,Markdown,Mark,Meter,active,progress,request,messageOf,date,sources,phaseText,useTime,type State,type Member,type Provider,type Project,type DialogState,type Proposal} from './core'
import {profiles,suggest,available as canAssign} from './capabilities'
import {CodexModel,useAgentModel} from './codex-model'
import {StarterFiles,type Attachment} from './editions'
import {Segments,transition} from './motion'

type Props={d:DialogState,close:()=>void}
const keys=Object.keys(sources) as Provider[]
const agent=(provider:Provider):Member=>({provider,id:provider,name:sources[provider].name,model:sources[provider].default,role:'主管',instructions:''})
const channel=(provider:Provider,demo:boolean)=>(demo?'demo:':'live:')+provider
const drafts=new Map<string,string>()
function useConnection(provider:Provider,demo:boolean){
  const {data}=useApp()
  if(provider==='antigravity'){
    const g=data.antigravity
    const available=g.installed&&g.ready!==false&&!g.blocked
    return {available:demo||available,label:demo?'本机演练，不消耗额度':g.reason|| (g.blocked?'反重力额度已用完，请在模型连接中刷新。':'反重力 · '+gravityLabel(data)+' · 仅用方案额度')}
  }
  const available=provider==='codex'?data.account?.ready!==false:!!data.keys[provider]
  return {available:demo||available,label:demo?'本机演练，不消耗额度':!available?provider==='codex'?'请检查订阅登录':'需要配置 API 密钥':provider==='codex'?'ChatGPT 订阅':sources[provider].service+' 可能收费'}
}
function Mode({demo,set}:{demo:boolean,set:(v:boolean)=>void}){
  return <Segments label="模型模式" value={demo} className="toggle source-mode">
    <button type="button" aria-pressed={!demo} onClick={()=>set(false)}>真实模型</button>
    <button type="button" aria-pressed={demo} onClick={()=>set(true)}>本机演练</button>
  </Segments>
}
export function AgentsNav(){
  const {data,show}=useApp()
  const [expanded,set]=useState(true)
  return <section className="agent-list">
    <div className="nav-section line"><button aria-expanded={expanded} onClick={()=>set(!expanded)}>Agent 成员<ChevronDown size={12}/></button><div className="grow"/>
      <Icon title="管理模型连接" onClick={()=>show({type:'settings'})}><Settings2/></Icon></div>
    {expanded&&keys.map(provider=>{
      const m=agent(provider),busy=data.requests.some(r=>r.key.endsWith(':'+provider))
      const label=provider==='antigravity'?gravityLabel(data):provider==='codex'?data.account?.ready===false?'检查登录':'订阅':data.keys[provider]?'API':'未连接'
      return <button key={provider} className="nav-row member-row" aria-label={'与 '+m.name+' 私聊'} onClick={()=>show({type:'direct',provider})} title={m.name+' · '+profiles[provider].focus+' · 单独会话'}>
        <Avatar person={m} size={21}/><span>{m.name}</span><div className="grow"/>{busy?<i className="live-dot"/>:<small>{label}</small>}<MessageCircle size={14}/>
      </button>
    })}
  </section>
}
export function sortProjects(list:Project[]){
  const recent=(p:Project)=>p.messages.at(-1)?.at||p.created
  return list.slice().sort((a,b)=>Number(!!b.company)-Number(!!a.company)||Number(!b.tasks.length)-Number(!a.tasks.length)||recent(b)-recent(a))
}
function ProposalRow({item}:{item:Proposal}){
  const {show}=useApp()
  return <button className="desk-row line" onClick={()=>show({type:'proposal',id:item.id})}>
    <Avatar person={item.agent} size={23}/><span className="grow">{item.name||item.goal}</span>
    {item.demo&&<small className="demo-small">演练</small>}<small>{item.status==='planning'?'主管正在组队':item.status==='error'?'待处理':'待确认'}</small><ChevronRight size={14}/>
  </button>
}
export function Home(){
  const {choose,data,show}=useApp()
  const projects=sortProjects(data.projects.filter(x=>!x.archived)).filter(p=>p.company||p.tasks.length||p.messages.length)
  return <main className="work start">
    <div className="desk">
      <div className="line desk-title"><h1>新建任务</h1><div className="grow"/><button className="plain" onClick={()=>show({type:'import'})}><FileText size={15}/>引用 Codex 会话</button></div>
      <Assignment d={{type:'assign'}} close={()=>{}} home/>
      <div className="desk-people line"><span>单独会话</span>{keys.map(k=><button key={k} className="plain" title={'与 '+sources[k].name+' 私聊'} onClick={()=>show({type:'direct',provider:k})}>
        <Avatar person={agent(k)} size={18}/>{sources[k].name}</button>)}</div>
      {!!data.proposals.length&&<section><h3>待确认的方案</h3>{data.proposals.map(d=><ProposalRow key={d.id} item={d}/>)}</section>}
      <section><h3>公司与项目</h3>
        {projects.map(p=>{
          const tasks=active(p),{value,max,accepted}=progress(p),running=tasks.some(t=>t.status==='working')
          return <button className="line desk-row" key={p.id} onClick={()=>transition('page',()=>choose(p.id))}>
            <Mark p={p}/><span className="grow">{p.name}</span>{p.demo&&<small className="demo-small">演练</small>}
            {running&&<i className="live-dot"/>}<small>{p.members.length} 人</small><Meter value={value} label="进度" max={max}/><small>{accepted} / {tasks.length} 已验收</small><ChevronRight size={15}/>
          </button>
        })}
      </section>
    </div>
  </main>
}
export function Assignment({d,close,home=false}:Props&{home?:boolean}){
  const {show,act,data}=useApp()
  const [provider,setProvider]=useState<Provider>(d.provider||'codex')
  const [demo,setMode]=useState(!!d.demo)
  const {model,setModel,resetModel}=useAgentModel(provider,d.model,demo)
  const cacheKey='assign:'+(d.provider||'new')+':'+(d.demo?'demo':'live')
  const [goal,setGoal]=useState(d.text??drafts.get(cacheKey)??'')
  const [files,setFiles]=useState<Attachment[]>(d.files||[]),[attach,setAttach]=useState(!!d.files?.length)
  const [options,setOptions]=useState(false),[include,setInclude]=useState(!!d.contextHead)
  const linked=d.contextHead&&d.provider===provider&&d.demo===demo
  const {available,label}=useConnection(provider,demo)
  const busy=data.requests.find(r=>r.key===channel(provider,demo))
  const who=sources[provider].name
  const pick=suggest(goal,keys.map(agent))
  const ready=pick&&(demo||pick.member.provider===provider||canAssign(pick.member.provider,data,!!data.keys[pick.member.provider]))
  async function submit(){
    if(!demo){
      const checks=[]
      if(provider!=='codex'&&Date.now()-(data.account?.at||0)>60000)checks.push(act({type:'connection'}))
      if(provider!=='antigravity'&&data.antigravity.installed&&Date.now()-(data.antigravity.at||0)>60000)checks.push(act({type:'gravityConnection'}))
      await Promise.all(checks)
    }
    const r=await act({type:'draft',goal,provider,model,files,contextHead:linked&&include?d.contextHead:undefined,confirm:true,demo})
    if(d.back&&drafts.get(channel(provider,demo))?.trim()===goal.trim())drafts.delete(channel(provider,demo))
    drafts.delete(cacheKey);setGoal('');setFiles([]);setAttach(false)
    show({type:'proposal',id:r.draftId})
  }
  return <div className={'brief-wrap'+(home?' on-desk':'')}>
    <div className="brief-body">
      <textarea data-focus aria-label="任务需求" value={goal} onChange={e=>{setGoal(e.target.value);drafts.set(cacheKey,e.target.value)}} maxLength={16000} rows={home?4:5}
        placeholder="想让团队完成什么？写下目标、交付物或要求…"/>
      <small className="agent-focus" role="status">{pick?'专长匹配 · '+pick.member.name+' · '+profiles[pick.member.provider].focus+(ready?'':'（需检查连接）'):who+' · '+profiles[provider].focus}</small>
      {linked&&<label className="line include-context"><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/>主管可参考最近 6 条私聊，团队只接收任务内容</label>}
      {attach&&<StarterFiles standalone files={files} setFiles={setFiles} sourceId="" setSource={()=>{}}/>}
      <div className="line brief-tools">
        <span className="supervise">主管</span>
        <span className="pick-agent line"><Avatar person={agent(provider)} size={21}/><b>{who}</b><ChevronDown size={14}/>
          <select aria-label="选择主管" value={provider} onChange={e=>{const k=e.target.value as Provider;setProvider(k);resetModel();setOptions(false)}}>
            {keys.map(k=><option key={k} value={k}>{sources[k].name} · {k==='antigravity'?gravityLabel(data):k==='codex'?'订阅':data.keys[k]?'API':'未连接'}</option>)}
          </select>
        </span>
        <Icon title="添加任务文件" aria-expanded={attach} className={attach?'selected-text':''} onClick={()=>setAttach(!attach)}><Paperclip/></Icon>
        {!attach&&!!files.length&&<small>{files.length} 个文件</small>}
        {provider==='codex'?<CodexModel label="Codex 主管模型" value={model} onChange={setModel}/>:provider==='gemini'?<GeminiModel label="Gemini 主管模型" value={model} onChange={setModel}/>:provider!=='antigravity'&&<Icon title="指定模型 ID" aria-expanded={options} onClick={()=>setOptions(!options)}><Settings2/></Icon>}
        <div className="grow"/><Mode demo={demo} set={setMode}/>
      </div>
      {provider==='antigravity'?<label className="line agent-model">模型<GravityModel value={model} onChange={setModel}/></label>:options&&<label className="line agent-model">模型 ID<input maxLength={100} placeholder="输入模型 ID" value={model} onChange={e=>setModel(e.target.value)}/></label>}
    </div>
    <div className="brief-footer line">
      {d.back&&<Icon title="返回私聊" onClick={()=>show({type:'direct',provider:d.provider,demo:d.demo,model:provider===d.provider&&demo===d.demo?model:d.model})}><ArrowLeft/></Icon>}
      <div className="grow"><small>{busy?'当前 Agent 正在处理请求':label+(available&&!demo?' · 调用 1 次':'')}</small>
        {available&&<small>{files.length?'将附上 '+files.length+' 个文件。':''}确认方案后再建公司。</small>}</div>
      {!home&&!d.back&&<button className="plain cancel-brief" onClick={close}>取消</button>}
      {available?<BusyButton disabled={!goal.trim()||!!busy||(!model.trim()&&provider!=='codex')} run={submit} className="primary">
        {demo?'演练组队':'请 '+who+' 组队'}<ArrowRight size={14}/></BusyButton>:<button className="secondary" onClick={()=>show({type:'settings'})}>模型连接<ChevronRight size={15}/></button>}
    </div>
  </div>
}


type Recruit={key:string,name:string,provider:Provider,role:string,instructions:string,model?:string}
type WorkItem={key:string,title:string,brief:string,owner:string,depends:string[]}
type Plan={name:string,summary:string,people:Recruit[],chapters:{title:string,tasks:WorkItem[]}[]}
type Draft=Proposal&{version?:number,contextHead?:string,error?:string,plan?:Plan,allowed:Provider[],files:Record<string,string>}
export function ProposalReview({d,close}:Props){
  const {data,act,report,show,choose}=useApp()
  const item=data.proposals.find(x=>x.id===d.id)
  const job=data.requests.find(x=>x.draftId===d.id)
  const [draft,setDraft]=useState<Draft>(),[plan,update]=useState<Plan>(),[edit,setEdit]=useState(false)
  const [discard,setDiscard]=useState(false)
  useEffect(()=>{
    if(!item||item.status==='planning')return
    let alive=true
    request({type:'proposal',draftId:d.id}).then(r=>{if(alive){setDraft(r.draft);const plan:Plan|undefined=r.draft.plan
      update(plan&&{...plan,people:plan.people.map(m=>m.provider==='gemini'&&!m.model?{...m,model:r.draft.agent.provider==='gemini'?r.draft.agent.model:preferredGemini()}:m)})}}).catch(e=>{if(alive)report(messageOf(e))})
    return()=>{alive=false}
  },[item?.status,d.id])
  if(!item)return <div className="form-body">这个方案已经处理。</div>
  const lead=item.agent
  const tasks=plan?.chapters.flatMap(c=>c.tasks)||[]
  const members=[{...lead,key:'lead'},...plan?.people||[]]
  const changeWork=(key:string,part:Partial<WorkItem>)=>update(p=>p&&({...p,chapters:p.chapters.map(c=>({...c,tasks:c.tasks.map(t=>t.key===key?{...t,...part}:t)}))}))
  const changeMember=(key:string,part:Partial<Recruit>)=>update(p=>p&&({...p,people:p.people.map(m=>m.key===key?{...m,...part}:m)}))
  function retry(){
    if(draft)show({type:'assign',text:draft.goal,demo:draft.demo,provider:lead.provider,model:lead.model,contextHead:draft.contextHead,files:Object.entries(draft.files).map(([path,content])=>({path,content}))})
  }
  async function create(){
    const r=await act({type:'establish',draftId:d.id,plan,version:draft?.version})
    choose(r.projectId);close();report('公司已创建，可执行本轮或打开调度设置。')
  }
  if(item.status==='planning'||!draft)return <div className="forming">
    <div className="formation-mark"><Avatar person={lead} size={38}/><i/><i/><i/></div>
    <h2>{lead.name} 正在安排分工</h2>
    {job&&<RequestProgress job={job}/>}
    <p>可以关闭窗口，稍后在任务首页查看方案。</p>
    {job&&<BusyButton className="secondary" run={()=>act({type:'cancelRequest',requestId:job.id})}><Square size={11}/>停止组队</BusyButton>}
  </div>
  return <>
    <div className="form-body staff-body">
      <div className="proposal-top line"><Avatar person={lead} size={27}/><b>{lead.name} · 主管</b>{lead.provider==='codex'&&<small className="lead-model">{lead.model||'CLI 默认'}</small>}{draft.demo&&<small className="demo-small">本机演练</small>}<div className="grow"/>
        {plan&&(!edit?<button className="plain" onClick={()=>setEdit(true)}><Pencil size={14}/>调整分工</button>:
          <BusyButton className="plain" run={async()=>{
            const r=await act({type:'updateDraft',draftId:d.id,plan,version:draft.version})
            setDraft({...draft,version:r.version});update(r.plan);setEdit(false)
          }}><Check size={14}/>保存调整</BusyButton>)}</div>
      {draft.error&&<p className="error-box">{draft.error}</p>}
      <details className="goal-detail"><summary>原始需求{Object.keys(draft.files).length?' · '+Object.keys(draft.files).length+' 个文件':''}</summary>
        <p>{draft.goal}</p>{Object.keys(draft.files).map(path=><small key={path}>{path}　</small>)}</details>
      {plan&&<>
        {edit?<label>公司名称<input maxLength={32} value={plan.name} onChange={e=>update({...plan,name:e.target.value})}/></label>:<div className="proposal-title"><h2>{plan.name}</h2><p>{plan.summary}</p></div>}
        <div>
          <h4>拟加入成员 · {plan.people.filter(m=>tasks.some(t=>t.owner===m.key)).length}</h4>
          {!plan.people.length&&<div className="staff-line line">本任务由主管独立交付。</div>}
          {plan.people.map((m,i)=><div className={'staff-line line'+(edit&&(m.provider==='codex'||m.provider==='gemini')?' staff-codex':'')} key={m.key} style={{animationDelay:i*55+'ms'}}>
            <Avatar person={agent(m.provider)} size={23}/>
            {edit?<><input aria-label={'成员 '+(i+1)+' 名称'} value={m.name} maxLength={24} onChange={e=>changeMember(m.key,{name:e.target.value})}/>
              <input aria-label={'成员 '+(i+1)+' 职责'} value={m.role} maxLength={24} onChange={e=>changeMember(m.key,{role:e.target.value})}/>
              <Select value={m.provider} aria-label={'成员 '+(i+1)+' 模型来源'} onChange={e=>changeMember(m.key,{provider:e.target.value as Provider,model:e.target.value==='gemini'?(lead.provider==='gemini'?lead.model:preferredGemini()):undefined})}>
                {draft.allowed.map(k=><option key={k} value={k}>{sources[k].name}</option>)}
              </Select>
              {m.provider==='gemini'&&<div className="staff-model line">模型<GeminiModel label={'成员 '+(i+1)+' Gemini 模型'} value={m.model??(lead.provider==='gemini'?lead.model:preferredGemini())} onChange={model=>changeMember(m.key,{model})}/></div>}
              {m.provider==='codex'&&<div className="staff-model line">模型<CodexModel label={'成员 '+(i+1)+' Codex 模型'} value={m.model??(lead.provider==='codex'?lead.model:'')} onChange={model=>changeMember(m.key,{model})}/></div>}
            </>:<><b>{m.name}</b><span className="grow">{m.role}</span><small>{tasks.some(t=>t.owner===m.key)?m.provider==='codex'?'Codex · '+((m.model??(lead.provider==='codex'?lead.model:''))||'CLI 默认'):m.provider==='gemini'?m.model:sources[m.provider].name:'未分配，不加入'}</small></>}
          </div>)}
        </div>
        <div className="staff-plan">
          <h4>任务安排 · {plan.chapters.length} 章 / {tasks.length} 项</h4>
          {plan.chapters.map((c,i)=><section key={i}>
            <div className="line chapter-name"><small>{String(i+1).padStart(2,'0')}</small>
              {edit?<input aria-label={'章节 '+(i+1)} maxLength={32} value={c.title} onChange={e=>update({...plan,chapters:plan.chapters.map(x=>x===c?{...x,title:e.target.value}:x)})}/>:<b>{c.title}</b>}
            </div>
            {c.tasks.map(t=><div key={t.key} className="staff-task">
              <div className="line"><CornerDownRight size={14}/>
                {edit?<><input className="grow" maxLength={100} aria-label={'任务 '+t.title} value={t.title} onChange={e=>changeWork(t.key,{title:e.target.value})}/>
                  <Select value={t.owner} aria-label={'分配 '+t.title} onChange={e=>changeWork(t.key,{owner:e.target.value})}>
                    {members.map(m=><option value={m.key} key={m.key}>{m.name}</option>)}
                  </Select></>:<><details className="grow"><summary>{t.title}</summary><p>{t.brief}</p>{members.filter(m=>m.key===t.owner).map(m=><small key={m.key}>{sources[m.provider].name} · {profiles[m.provider].focus}</small>)}</details><small>{members.find(m=>m.key===t.owner)?.name}</small></>}
              </div>
              {edit&&<textarea value={t.brief} maxLength={2400} aria-label={t.title+' 交付要求'} onChange={e=>changeWork(t.key,{brief:e.target.value})}/>}
              {!!t.depends.length&&<small>等待 {t.depends.map(k=>tasks.find(x=>x.key===k)?.title).join('、')}</small>}
            </div>)}
          </section>)}
        </div>
        <small>每项交付都会交给主管审核。创建公司后，团队等待你的执行确认。</small>
      </>}
    </div>
    <footer className="line">
      {discard?<><span className="grow">移除这份方案？</span><button className="plain" onClick={()=>setDiscard(false)}>取消</button>
        <BusyButton className="secondary danger" run={async()=>{await act({type:'dismissDraft',draftId:d.id});close()}}>确认移除</BusyButton></>:
        <><button className="plain" onClick={()=>setDiscard(true)}>移除方案</button><div className="grow"/>
        <button className={plan?'secondary':'primary'} onClick={retry}>修改需求</button>
        {plan&&<BusyButton className="primary" run={create}><Check size={14}/>创建公司</BusyButton>}</>}
    </footer>
  </>
}
function elapsedTime(ms:number){
  const s=Math.max(0,Math.floor(ms/1000))
  return s<60?s+' 秒':Math.floor(s/60)+' 分 '+String(s%60).padStart(2,'0')+' 秒'
}
function RequestProgress({job,person}:{job:State['requests'][number],person?:Member}){
  const now=useTime(1000)
  const {online}=useApp()
  const elapsed=now-job.start
  const label=!online?'本地服务连接中断':now>=job.deadline?'正在核对请求状态':job.phase?phaseText[job.phase]:'准备请求'
  return <div className="direct-pending">
    <div className="line">{person?<><Avatar person={person} size={27}/><b>{person.name}</b></>:<i className="spinner"/>}<span role="status">{label}</span><span aria-hidden="true">·</span><time aria-live="off">{elapsedTime(elapsed)}</time></div>
    {!online?<small>正在尝试恢复连接。请勿重复发送。</small>:elapsed>=15000&&<small>可以先关掉窗口，回复会保存在这里。单次等待上限为 {elapsedTime(job.deadline-job.start)}。</small>}
  </div>
}
type PrivateMessage={id:string,from:string,at:number,text:string,kind?:string,duration?:number,model?:string}
function ResponseTime({m,prior}:{m:PrivateMessage,prior?:PrivateMessage}){
  const duration=m.duration??(prior?.from==='me'?m.at-prior.at:0)
  if(duration<1000||m.from==='me')return null
  return <small>用时 {elapsedTime(duration)}</small>
}
type Thread={messages:PrivateMessage[],more:boolean}
export function Direct({d}:Props){
  const {data}=useApp(),provider=d.provider!
  const ongoing=data.requests.find(r=>r.key.endsWith(':'+provider))
  const [demo,set]=useState(d.demo??(ongoing?ongoing.key.startsWith('demo:'):(data.threads[channel(provider,true)]||0)>(data.threads[channel(provider,false)]||0)))
  return <PrivateThread key={channel(provider,demo)} provider={provider} demo={demo} model={(provider==='codex'||provider==='gemini')&&demo!==d.demo?undefined:d.model} set={set}/>
}
function PrivateThread({provider,demo,set,model:initial}:{provider:Provider,demo:boolean,model?:string,set:(v:boolean)=>void}){
  const {data,act,show,report}=useApp()
  const key=channel(provider,demo),version=data.threads[key],person=agent(provider)
  const [text,update]=useState(drafts.get(key)||'')
  const {model,setModel}=useAgentModel(provider,initial,demo)
  const [settings,open]=useState(false)
  const [thread,setThread]=useState<Thread>(),[loading,wait]=useState(false)
  const [refresh,setRefresh]=useState(0),[readError,setReadError]=useState('')
  const box=useRef<HTMLDivElement>(null),field=useRef<HTMLTextAreaElement>(null)
  const job=data.requests.find(j=>j.key===key)
  const {available,label}=useConnection(provider,demo)
  const head=thread?.messages.at(-1)
  const query={type:'thread',provider,demo}
  const change=(s:string)=>{update(s);drafts.set(key,s)}
  useEffect(()=>{
    let alive=true
    request(query).then(r=>{if(alive){setThread(r);setReadError('')}}).catch(e=>{if(alive)setReadError(messageOf(e))})
    return()=>{alive=false}
  },[version,refresh])
  useLayoutEffect(()=>{if(box.current)box.current.scrollTop=box.current.scrollHeight},[head?.id,job?.id])
  useLayoutEffect(()=>{field.current?.focus()},[])
  async function send(){
    if(!text.trim()||job||loading||!available||!thread||readError)return
    wait(true)
    try{await act({type:'direct',provider,demo,model,text,confirm:true});change('')}
    catch(e){report(messageOf(e))}finally{wait(false);field.current?.focus()}
  }
  function assign(quote?:string){
    const topic=thread?.messages||[],recent=topic.slice(topic.findLastIndex(m=>m.kind==='reset')+1)
    const goal=quote||text.trim()||recent.findLast(m=>m.from==='me')?.text||''
    show({type:'assign',provider,demo,model,text:goal.slice(0,16000),contextHead:recent.length?head?.id:undefined,back:true})
  }
  return <div className="direct">
    <div className="line direct-tools">
      <Avatar person={person} size={24}/><Mode demo={demo} set={set}/><div className="grow"/>
      {provider==='codex'?<CodexModel value={model} onChange={setModel}/>:provider==='antigravity'?<GravityModel value={model} onChange={setModel}/>:provider==='gemini'?<GeminiModel value={model} onChange={setModel}/>:<Icon title="指定模型 ID" onClick={()=>open(!settings)}><Settings2/></Icon>}
      <BusyButton title="新话题保留此前记录，下一条消息将从空白开始" disabled={!head||head.kind==='reset'||!!job} className="plain" run={()=>act({type:'newTopic',provider,demo})}><MessageSquarePlus size={15}/>新话题</BusyButton>
    </div>
    {settings&&<label className="line agent-model">模型 ID<input maxLength={100} value={model} placeholder="输入模型 ID" onChange={e=>setModel(e.target.value)}/></label>}
    <div ref={box} className="direct-log" aria-live="polite">
      {!thread?(readError?null:<i className="spinner"/>):!thread.messages.length?<div className="direct-intro">
        <Avatar person={person} size={41}/><h2>{person.name}</h2><p>在这里单独聊需求。准备好后，<br/>点「指派任务」让 {person.name} 担任主管。</p>
      </div>:<>
        {thread.more&&<BusyButton className="subtle" run={async()=>{
          const r=await request({...query,before:thread.messages[0].id})
          const top=box.current!.scrollHeight
          setThread({messages:[...r.messages,...thread.messages],more:r.more})
          requestAnimationFrame(()=>{if(box.current)box.current.scrollTop=box.current.scrollHeight-top})
        }}>更早的消息</BusyButton>}
        {thread.messages.map((m,i)=>m.from==='system'?<div className={'direct-divider '+(m.kind?'':'danger')} key={m.id}>{m.text}</div>:
          <article key={m.id} className="direct-message">
            <Avatar person={m.from==='me'?undefined:person} me size={27}/><div className="grow">
              <div className="line"><b>{m.from==='me'?'我':person.name}</b><small>{date(m.at)}</small>{!demo&&m.from==='codex'&&m.model&&<small className="reply-model" title={m.model}>{m.model}</small>}<ResponseTime m={m} prior={thread.messages[i-1]}/><div className="grow"/><CopyBtn text={m.text}/>
                <Icon title="用这条消息指派任务" onClick={()=>assign(m.text)}><ClipboardList/></Icon></div>
              <Markdown text={m.text}/>
            </div>
          </article>)}
      </>}
      {readError&&<div className="line direct-divider danger">{readError}<button className="text-action" onClick={()=>setRefresh(n=>n+1)}>重新读取</button></div>}
      {job&&<RequestProgress job={job} person={person}/>}
    </div>
    <div className="direct-entry">
      <div className="direct-editor">
        <textarea aria-label="私聊消息" data-focus ref={field} rows={3} disabled={loading} maxLength={8000} placeholder={'给 '+person.name+' 发消息…'} value={text} onChange={e=>change(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void send()}}}/>
        <div className="line"><button className="plain" onClick={()=>assign()} disabled={!!job||!thread}><ClipboardList size={15}/>指派任务</button><div className="grow"/>
          {!available&&!job?provider==='antigravity'&&data.antigravity.installed?<BusyButton className="secondary" run={()=>act({type:'gravityConnection'})}>重新检查额度</BusyButton>:<button className="secondary" onClick={()=>show({type:'settings'})}>模型连接</button>:job?
          <BusyButton className="secondary" run={()=>act({type:'cancelRequest',requestId:job.id})}><Square size={12}/>停止</BusyButton>:
          <button className="primary" disabled={!text.trim()||loading||!thread||!!readError} onClick={()=>void send()}>发送<ArrowUp size={14}/></button>}
        </div>
      </div>
      <small>{label}{!demo&&available?provider==='antigravity'?' · 附最近 12 条消息':' · 每条调用 1 次，附带本话题最近 12 条消息':' · 记录仅在此会话中显示'}</small>
    </div>
  </div>
}

