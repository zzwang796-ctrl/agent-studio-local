import {profiles} from './capabilities'
import {GeminiModel,preferredGemini} from './gemini-model'
import React,{useState,useEffect,useRef} from 'react'
import {AlertCircle, ArrowDown, ArrowRight, ArrowUp, Check, ChevronDown, ChevronRight, ClipboardList, CornerDownRight, Download, FileText, Folder, GripVertical, Info, ListChecks, MessageSquare, Play, Plus, RotateCcw, Search, Settings2, ShieldCheck, SquareTerminal, Trash2, UserRoundPlus, Users, Workflow, X} from 'lucide-react'
import {GravityModel,gravityLabel,needsKey,name,addressed,labels,member,Avatar,Select,Icon,CopyBtn,StatusIcon,Clear,Empty,BusyButton,Markdown,useApp,request,messageOf,priority,sources,current,date,type Provider,type Step,type Member,type Task,type DialogState} from './core'
import {CodexModel} from './codex-model'
import {Segments,allowMotion} from './motion'
import {Assignment,Direct,ProposalReview} from './agents'
import {DispatchForm,Organization,QuickTask,Handover} from './company'
import {Settings,ImportThreads} from './settings'
import {ChapterEdit,ChapterPicker,MoveItem,StarterFiles,type Attachment} from './editions'
import {ChangeFeed,PreviewDialog,DeliveryLink} from './delivery'

import {Round} from './round'

type FormProps={d:DialogState,close:()=>void}
const titles:Record<DialogState['type'],string>={
  handover:'交付验收',assign:'新建任务',direct:'单独会话',proposal:'组队方案',dispatch:'主管调度',org:'公司团队',chapter:'编辑章节',move:'移动子任务',preview:'交付预览',changes:'改动与交付',
  new:'新建任务',edit:'编辑任务',rename:'重命名项目',member:'团队成员',settings:'模型连接与设置',search:'快速查找',
  run:'确认运行',discussion:'发起讨论',message:'消息详情',round:'本轮回复',rework:'退回修改',note:'手动交付',import:'从 Codex 引用消息',shutdown:'关闭本地服务'
}
export function Dialog({d}:{d:DialogState}){
  const {show,p,toast}=useApp()
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const x=ref.current!
    x.showModal()
    x.querySelector<HTMLElement>('[data-focus]')?.focus()
    return()=>x.close()
  },[])
  const close=()=>show(null)
  function dismiss(){
    const dialog=ref.current
    if(!dialog||!allowMotion()){close();return}
    if(dialog.dataset.leaving)return
    dialog.dataset.leaving='true'
    const fade=dialog.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(4px) scale(.99)'}],{duration:135,easing:'ease-in',fill:'forwards'})
    fade.finished.then(()=>{if(dialog===ref.current)close()},()=>{if(dialog===ref.current)close()})
  }
  const props={d,close}
  const title=d.type==='direct'?'与 '+sources[d.provider!].name+' 私聊':d.type==='assign'&&d.provider?'指派任务':d.type==='chapter'&&!d.id?'新建章节':d.type==='member'&&!d.id?'添加成员':d.type==='run'&&p.demo?'本机演练':d.type==='new'&&d.chapterId?'添加子任务':titles[d.type]
  return <dialog aria-labelledby="dialog-title" className={'dialog d-'+d.type} ref={ref} onCancel={e=>{e.preventDefault();dismiss()}} onClick={e=>{if(e.target===ref.current&&['search','message'].includes(d.type))dismiss()}}>
    <div className="dialog-layout">
      <div className="dialog-header line"><h2 id="dialog-title">{title}</h2>
        {p.demo&&['new','discussion','member','run','edit'].includes(d.type)&&<span className="demo-small">演示项目</span>}
        <div className="grow"/><Icon title="关闭" onClick={dismiss}><X/></Icon>
      </div>
      {toast&&<div role="status" className="modal-status">{toast}</div>}
      {d.type==='handover'?<Handover/>:d.type==='new'&&d.id!=='advanced'?<QuickTask {...props}/>:d.type==='direct'?<Direct {...props}/>:d.type==='assign'?<Assignment {...props}/>:d.type==='proposal'?<ProposalReview {...props}/>:d.type==='dispatch'?<DispatchForm {...props}/>:d.type==='org'?<Organization/>:d.type==='chapter'?<ChapterEdit {...props}/>:d.type==='move'?<MoveItem {...props}/>:d.type==='preview'?<PreviewDialog d={d}/>:d.type==='changes'?<ChangeFeed/>:
        d.type==='settings'?<Settings/>:d.type==='import'?<ImportThreads draft={d}/>:d.type==='search'?<SearchBox/>:d.type==='run'?<Run {...props}/>:d.type==='member'?<Person {...props}/>:d.type==='new'||d.type==='edit'||d.type==='discussion'?<NewTask {...props}/>:d.type==='round'?<Round d={d}/>:d.type==='message'?<Message {...props}/>:<Simple {...props}/>}
    </div>
  </dialog>
}
export function ErrorBox({text}:{text:string}){return text?<p className="error-box" role="alert"><AlertCircle size={16}/>{text}</p>:null}
export function Form({children,ok,cancel,submit,disabled=false}:{children:React.ReactNode,ok:string,cancel:()=>void,submit:()=>Promise<void>,disabled?:boolean}){
  const [error,setError]=useState(''),[pending,setPending]=useState(false)
  async function run(e:React.FormEvent){
    e.preventDefault()
    if(pending||disabled)return
    setError('');setPending(true)
    try{await submit()}catch(err){setError(messageOf(err))}finally{setPending(false)}
  }
  return <form onSubmit={run} className="form"><div className="form-body">{children}<ErrorBox text={error}/></div>
    <footer className="line"><button type="button" className="secondary" onClick={cancel}>取消</button>
      <button type="submit" className="primary" disabled={disabled||pending}>{pending?'处理中…':ok}</button></footer>
  </form>
}
function NewTask({d,close}:FormProps){
  const {p,act,select,show,report,pair,choose,my}=useApp()
  const target=p.tasks.find(t=>t.id===d.id)
  const edit=!!target,discussion=d.type==='discussion'||target?.discussion
  const [title,setTitle]=useState(target?.title||d.title||'')
  const [brief,setBrief]=useState(target?.brief||d.text||'')
  const [pr,setPr]=useState(target?.priority||'normal')
  const [cid,setCid]=useState(target?.chapterId||p.chapters.find(c=>c.id===d.chapterId)?.id||p.chapters[0].id)
  const [fileMode,setFilesOn]=useState(!discussion&&(target?!!target.fileMode:true))
  const [files,setFiles]=useState<Attachment[]>(d.files||[])
  const [sourceId,setSource]=useState(d.sourceId||'')
  const [sourceHead,setSourceHead]=useState(p.tasks.find(t=>t.id===d.sourceId)?.head)
  const offset=target?.index||0
  const [steps,setSteps]=useState<Step[]>(()=>{
    if(target)return target.steps.slice(offset)
    const base=member(p,'codex')||p.members[1]||p.members[0]
    const reviewer=member(p,p.company?.lead||'reviewer')||p.members[3]||p.members[0]
    const ids=discussion&&pair?pair:d.mid?[d.mid]:(discussion||p.subscription||p.company)&&base!==reviewer?[base.id,reviewer.id]:[base.id]
    return ids.map(agent=>({agent,note:''}))
  })
  const [details,setDetails]=useState(false)
  const [plan,setPlan]=useState(!!target?.steps[offset]?.plan)
  const [lead,setLead]=useState(target?.steps[offset]?.agent||d.mid||p.members[0].id)
  const update=(index:number,part:Partial<Step>)=>setSteps(s=>s.map((v,i)=>i===index?{...v,...part}:v))
  const move=(i:number,dir:number)=>{
    const next=steps.slice()
    ;[next[i],next[i+dir]]=[next[i+dir],next[i]]
    setSteps(next)
  }
  function applyPlan(team:string[]){setSteps(team.map(agent=>({agent,note:''})))}
  const submit=async()=>{
    const r=await act({type:edit?'edit':'create',taskId:target?.id,index:offset,title:discussion&&!title?brief.trim().replace(/\s+/g,' ').slice(0,44):title,brief,priority:pr,discussion:!!discussion,steps:plan?[{agent:lead,note:'规划分工'}]:steps,autoPlan:plan,chapterId:cid,fileMode,...(fileMode&&!edit?{files,sourceId,sourceHead}:{})})
    const id=r.taskId||target?.id
    select(id);close()
    if((discussion||plan)&&!edit)show({type:'run',id,auto:true})
    else report(edit?'任务计划已更新':'已创建任务，点击运行即可开始')
  }
  return <Form ok={edit?'保存修改':discussion?'创建并预览讨论':plan?'创建并预览规划':'创建任务'} submit={submit} cancel={close} disabled={!steps.length||(discussion?!brief.trim():!title.trim())}>
    {p.demo&&!edit&&<div className="hint line"><Info size={15}/>这里仅作本机演练。<button type="button" className="text-action" onClick={()=>{if(my)choose(my);show({type:'assign',text:brief||title,demo:false})}}>改用真实项目</button></div>}
    {(!discussion||edit)&&<label>任务名称<input data-focus required maxLength={100} placeholder="例如，评审新版首页的注册流程" value={title} onChange={e=>setTitle(e.target.value)}/></label>}
    {!discussion&&<ChapterPicker value={cid} set={setCid}/>}
    <label>{discussion?'讨论主题':'任务说明'}<textarea data-focus={discussion?'yes':undefined} value={brief} required={discussion} maxLength={16000} onChange={e=>setBrief(e.target.value)} rows={3} placeholder={discussion?'提出一个问题，成员会按顺序结合前面的发言回复。':'说明目标、需要产出的文件和验收标准。'}/></label>
    {!edit&&!p.demo&&!discussion&&<button type="button" className="plain import-btn" onClick={()=>show({type:'import',title,text:brief})}><SquareTerminal size={14}/>从本机 Codex 引用文字</button>}
    {!discussion&&!target?.depends&&<>
      <div className="line"><span>交付方式</span><Segments label="交付方式" value={fileMode} className="toggle"><button type="button" aria-pressed={fileMode} onClick={()=>setFilesOn(true)}>文件与预览</button><button type="button" aria-pressed={!fileMode} onClick={()=>setFilesOn(false)}>仅文字</button></Segments></div>
      {fileMode&&!edit&&<StarterFiles files={files} setFiles={setFiles} sourceId={sourceId} setSource={s=>{setSource(s);setSourceHead(p.tasks.find(t=>t.id===s)?.head)}}/>}
      {edit&&target?.head&&<small>{fileMode?'继续使用当前文件版本。':'已保留旧版本，本轮仅交接文字。'}</small>}
      <div className="line"><span>优先级</span><Segments label="优先级" value={pr} className="toggle">{(Object.keys(priority) as Task['priority'][]).map(v=><button key={v} type="button" aria-pressed={pr===v} onClick={()=>setPr(v)}>{priority[v]}</button>)}</Segments></div>
    </>}
    {!discussion&&!offset&&!target?.depends&&<div className="line"><span>分工方式</span><Segments label="分工方式" value={plan} className="toggle"><button type="button" aria-pressed={!plan} onClick={()=>setPlan(false)}>手动安排</button><button type="button" aria-pressed={plan} onClick={()=>setPlan(true)}>负责人拆解</button></Segments></div>}
    {plan?<><label>任务负责人<Select value={lead} onChange={e=>setLead(e.target.value)}>{p.members.map(x=><option key={x.id} value={x.id}>{x.name} · {x.role}</option>)}</Select></label>
      <div className="hint">先让负责人安排 1 至 5 个步骤。你可以修改分工，确认前不会启动其他成员。</div></>:<>
    <div className="plan-header line"><b>{discussion?'发言顺序':'执行顺序'}</b><div className="grow"/>
      {!edit&&p.members.length>=4&&!p.company&&<><button type="button" className="chip-btn" onClick={()=>applyPlan([p.members[1].id,p.members[3].id])}>开发 → 评审</button>
      <button type="button" className="chip-btn" onClick={()=>applyPlan([0,2,1,3].map(i=>p.members[i].id))}>四人协作</button></>}
    </div>
    {offset>0&&<p className="muted">前 {offset} 步已交付，以下只修改后续安排。</p>}
    <div className="plan">
      {steps.map((s,i)=>{
        const m=member(p,s.agent)!
        return <div className="plan-step" key={i}>
          <div className="line"><span className="num">{i+offset+1}</span><Avatar person={m} size={25}/>
            <Select disabled={!!target?.depends&&offset+i===1} value={s.agent} aria-label={'第 '+(i+1)+' 步成员'} onChange={e=>update(i,{agent:e.target.value})}>
              {p.members.map(x=><option key={x.id} value={x.id}>{x.name} · {x.role}</option>)}
            </Select>
            <Icon title="向上移动" disabled={!!target?.depends||i===0} onClick={()=>move(i,-1)}><ArrowUp/></Icon>
            <Icon title="向下移动" disabled={!!target?.depends||i===steps.length-1} onClick={()=>move(i,1)}><ArrowDown/></Icon>
            <Icon title="移除步骤" disabled={!!target?.depends||steps.length===1} onClick={()=>setSteps(steps.filter((_,idx)=>idx!==i))}><X/></Icon>
          </div>
          {(details||s.note)&&<input aria-label={'步骤 '+(i+1)+' 要求'} maxLength={1200} value={s.note} placeholder="本步的具体要求（可选）" onChange={e=>update(i,{note:e.target.value})}/>}
        </div>
      })}
    </div>
    <div className="line plan-bottom"><button type="button" className="plain" disabled={!!target?.depends||steps.length+offset>=8} onClick={()=>setSteps([...steps,{agent:p.members.find(m=>!steps.some(s=>s.agent===m.id))?.id||p.members.find(m=>m.id!==steps.at(-1)?.agent)?.id||p.members[0].id,note:''}])}><Plus size={14}/>添加步骤</button>
      <div className="grow"/><button type="button" className="plain" onClick={()=>setDetails(!details)}>{details?'收起空白要求':'逐步设置要求'}</button></div>
    <small className="muted">{target?.depends?'执行人交付后由主管审核，不合格时退回。':discussion?'确认后每位成员按顺序回复一次。':'每步结果会交给下一位成员，最后由你验收。最多 8 步。'}</small>
    </>}
  </Form>
}
type Preview={actors:Member[],stamp:string,prompt:string,demo:boolean}
function Run({d,close}:FormProps){
  const {p,data,act,show,report,select}=useApp()
  const [plan,set]=useState<Preview>(),[error,setError]=useState('')
  const [auto,setAuto]=useState(!!d.auto)
  const t=p.tasks.find(x=>x.id===d.id)!
  const args={projectId:p.id,taskId:d.id,auto}
  useEffect(()=>{
    let on=true
    set(undefined);setError('')
    request({type:'preview',...args}).then(b=>{if(on)set(b)}).catch(e=>{if(on)setError(messageOf(e))})
    return()=>{on=false}
  },[auto])
  const actors=plan?.actors||[]
  const codex=actors.some(m=>m.provider==='codex')
  const missing=!p.demo&&actors.some(m=>m.provider==='antigravity'?!data.antigravity.installed:needsKey(m.provider)&&!data.keys[m.provider])
  const paid=!p.demo&&actors.some(m=>needsKey(m.provider))
  const submit=async()=>{
    await act({type:'run',taskId:d.id,auto,stamp:plan?.stamp,confirm:true})
    close();select(t.id);report(p.demo?'演练已开始，没有调用模型':'已开始，结果将出现在任务消息中')
  }
  return <Form ok={p.demo?'开始演练':'确认运行 '+actors.length+' 步'} submit={submit} cancel={close} disabled={!plan||missing}>
    <div className="line title-task"><small>{t.code}</small><b>{t.title}</b></div>
    {t.steps.length-t.index>1&&<Segments label="运行方式" value={auto} className="toggle run-modes"><button type="button" aria-pressed={!auto} onClick={()=>setAuto(false)}>仅当前一步</button><button type="button" aria-pressed={auto} onClick={()=>setAuto(true)}>依次执行剩余步骤</button></Segments>}
    <ErrorBox text={error}/>
    {plan?<><div className="plan confirm">{actors.map((a,i)=><div key={i} className="line plan-step">
      <span className="num">{i+t.index+1}</span><Avatar person={a} size={29}/>
      <span className="grow"><b>{a.name}</b><small>{t.steps[i+t.index]?.note||a.role}</small></span>
      <span className="model-label">{p.demo?'本机脚本':a.model||'Codex CLI 默认'}<small>{p.demo?'不计费':a.provider==='antigravity'?'反重力周额度':a.provider==='codex'?'ChatGPT 订阅':data.keys[a.provider]?sources[a.provider].service:'未配置密钥'}</small></span>
    </div>)}</div>
    {t.depends&&<div className="hint">会附上本公司任务目标与所依赖的上游交付。主管要求修改时会暂停，可调整后重新运行。</div>}
    {t.fileMode&&!t.steps[t.index]?.plan&&<div className="hint">文件交付 · {t.head?'将提供本任务 v'+t.versions+' 的全部文件。':'从空白版本开始。'}每步只保存到本任务的新版本，可预览和导出。不会覆盖电脑上的原文件。</div>}
    {p.demo?<div className="hint">每步约 2.5 秒，消息与页面示例由本机脚本生成，不会发出网络请求或使用订阅。</div>:<>
      <div className="hint"><b>本次授权最多 {actors.length} 次模型请求</b>
        <p>将发送本任务的要求、角色说明和近期消息。{t.steps[t.index]?.plan?'另附成员名称与职责，生成分工后会暂停。':''}{actors.length>1?'后续成员会收到前面的交付内容。':''}工作台不会自动重试。{paid?'外部 API 可能收费。':''}</p>
        {codex&&<p>Codex 使用本机 ChatGPT 登录，启动前会核对额度。五小时保留线为 {data.reserve}%，单次使用量无法预先锁定。</p>}
        {missing&&<button type="button" className="text-action" onClick={()=>show({type:'settings'})}>配置缺少的模型连接 →</button>}
      </div>
      <details><summary>预览第一步将发送的文字</summary><pre className="prompt">{plan.prompt}</pre></details>
    </>}
    </>:!error&&<p>正在生成执行预览…</p>}
  </Form>
}
function Person({d,close}:FormProps){
  const {p,act,show,report,select,data}=useApp()
  const m=member(p,d.id||'')
  const [nm,setName]=useState(m?.name||''),[role,setRole]=useState(m?.role||''),[instructions,setIns]=useState(m?.instructions||'')
  const [provider,setProvider]=useState<Provider>(m?.provider||'codex')
  const [model,setModel]=useState(m?.model||'')
  const list=p.tasks.filter(t=>!t.archived&&t.steps.some(s=>s.agent===m?.id))
  return <Form ok={m?'保存成员':'添加成员'} submit={async()=>{await act({type:'member',memberId:m?.id,provider,model,instructions,name:nm,role});close();report('已保存团队成员')}} cancel={close}>
    <div className="person-edit line"><Avatar person={{id:'',provider,avatar:m?.avatar,name:nm,model,role,instructions}} size={54}/>
      <label>成员名称<input data-focus required maxLength={24} value={nm} onChange={e=>setName(e.target.value)} placeholder="如 林舟"/></label>
      <label>团队职责<input required maxLength={24} value={role} onChange={e=>setRole(e.target.value)} placeholder="如 架构师"/></label>
    </div>
    <label>模型来源<Select value={provider} onChange={e=>{const k=e.target.value as Provider;setProvider(k);setModel(k==='gemini'?preferredGemini():sources[k].default)}}>
      {Object.entries(sources).map(([k,s])=><option key={k} value={k}>{s.name} · {s.service}</option>)}
    </Select></label>
    {provider==='codex'?<div className="member-model">模型<CodexModel label="成员 Codex 模型" value={model} onChange={setModel}/></div>:provider==='antigravity'?<label>模型<GravityModel value={model} onChange={setModel}/></label>:provider==='gemini'?<label>模型<GeminiModel label="成员 Gemini 模型" value={model} onChange={setModel}/></label>:<label>模型 ID<input required value={model} onChange={e=>setModel(e.target.value)}/></label>}
    {!p.demo&&<button type="button" className="plain" onClick={()=>show({type:'settings'})}><Settings2 size={15}/>{provider==='antigravity'?gravityLabel(data):provider==='codex'?data.account?.ready?'已检测到订阅':'检查本机登录':data.keys[provider]?'密钥已配置':'前往配置密钥'}</button>}
    <small className="skill-pick">全局专长 · {profiles[provider].focus}。{profiles[provider].boundary}</small>
    <label>角色说明<textarea rows={4} maxLength={2500} placeholder="成员在团队里负责什么、如何交付" value={instructions} onChange={e=>setIns(e.target.value)}/></label>
    {m&&<><div className="line"><b>参与的任务 · {list.length}</b><div className="grow"/><button type="button" className="plain" onClick={()=>show({type:'new',mid:m.id})}><Plus size={15}/>指派任务</button></div>
      <div className="results">{list.slice(0,6).map(t=><button type="button" onClick={()=>{close();select(t.id)}} className="line" key={t.id}><StatusIcon t={t} text={false}/>{t.code} · {t.title}</button>)}</div></>}
  </Form>
}
function Simple({d,close}:FormProps){
  const {p,act,report,data}=useApp()
  const target=d.projectId?data.projects.find(x=>x.id===d.projectId):p
  const t=p.tasks.find(t=>t.id===d.id)
  const [text,setText]=useState(d.type==='rename'?target?.name||'':''),[index,setIndex]=useState(Math.max(0,(t?.steps.length||1)-1))
  if(d.type==='shutdown')return <Form ok="关闭服务" cancel={close} submit={async()=>{await act({type:'shutdown'});close()}}><p>所有项目和历史记录会保留在本机。仅本次使用的密钥将被清除。需要使用时，请重新运行启动脚本。</p></Form>
  if(!t)return <Form ok="保存" cancel={close} submit={async()=>{
    await act({type:'rename',projectId:d.projectId||p.id,name:text});close();report('已保存项目')
  }}>
    <label>项目名称<input required data-focus value={text} maxLength={32} onChange={e=>setText(e.target.value)}/></label>
  </Form>
  const manual=d.type==='note'
  return <Form ok={manual?'提交交付':'退回此步骤'} cancel={close} submit={async()=>{await act({type:manual?'manual':'rework',index:manual?t.index:index,taskId:t.id,text});close();report(manual?'已提交结果':'已退回，等待重新执行')}}>
    <b>{t.code} · {t.title}</b>
    {!manual&&<label>退回到<Select value={index} onChange={e=>setIndex(Number(e.target.value))}>{t.steps.map((s,i)=><option key={i} value={i}>第 {i+1} 步 · {name(p,s.agent)}</option>)}</Select></label>}
    <label>{manual?'代替 '+name(p,current(t))+' 提交结果':'修改意见'}<textarea data-focus required maxLength={manual?20000:4000} rows={6} value={text} onChange={e=>setText(e.target.value)}/></label>
    <p className="muted">{manual?'消息将标注为手动交付，记录到当前步骤。':'原有消息保留，所选步骤及之后的进度将重置。'}不会调用模型。</p>
  </Form>
}
function Message({d,close}:FormProps){
  const {p,select}=useApp()
  const m=p.messages.find(m=>m.id===d.id)!
  const t=p.tasks.find(t=>t.id===m.taskId)
  return <div className="form-body"><div className="line"><Avatar person={member(p,m.from)} me={m.from==='me'}/><b>{name(p,m.from)}</b><ArrowRight size={14}/>{addressed(p,m)}<div className="grow"/><small>{date(m.at)}</small><CopyBtn text={m.text}/></div>
    {t&&<button className="ticket" onClick={()=>{select(t.id);close()}}>{t.code} {t.title}</button>}
    <DeliveryLink m={m}/>
    <Markdown text={m.text}/>{m.model&&<small className="muted">{m.example?'本地演练':m.model} · {((m.duration||0)/1000).toFixed(1)} 秒 {m.usage?' · 输入 '+(m.usage.input??'—')+' / 输出 '+(m.usage.output??'—')+' tokens':''}</small>}
  </div>
}
function SearchBox(){
  const {p,select,show}=useApp()
  const [q,setQ]=useState('')
  const match=(s:string)=>s.toLowerCase().includes(q.toLowerCase())
  const tasks=p.tasks.filter(t=>!t.archived&&match(t.title+t.code+t.brief))
  const messages=p.messages.filter(m=>match(m.text)).reverse()
  const team=p.members.filter(m=>match(m.role+m.name))
  return <div className="form-body"><label className="query"><Search size={16}/><input data-focus placeholder={'搜索 '+p.name+' 的任务、成员和原文'} value={q} onChange={e=>setQ(e.target.value)}/></label>
    <div className="results">
      {tasks.length>0&&<h4>任务和讨论</h4>}{tasks.slice(0,10).map(t=><button key={t.id} onClick={()=>{show(null);select(t.id)}}><StatusIcon t={t} text={false}/><small>{t.code}</small><span>{t.title}</span></button>)}
      {team.length>0&&<h4>成员</h4>}{team.map(m=><button key={m.id} onClick={()=>show({type:'member',id:m.id})}><Avatar person={m} size={24}/>{m.name}<small>{m.role}</small></button>)}
      {messages.length>0&&<h4>消息</h4>}{messages.slice(0,20).map(m=><button key={m.id} onClick={()=>show({type:'message',id:m.id})}><MessageSquare size={15}/><small>{name(p,m.from)}</small><span>{m.text}</span></button>)}
      {!messages.length&&!tasks.length&&!team.length&&<Empty title="未找到匹配内容"/>}
    </div>
  </div>
}

