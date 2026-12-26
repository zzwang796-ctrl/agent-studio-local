import React,{useEffect,useLayoutEffect,useState,useRef,useMemo} from 'react'
import {PanelRightClose,ArrowDown, ArrowRight, ArrowUp, AtSign, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleCheckBig, CircleDashed, Clock3, CornerUpLeft, Ellipsis, Expand, ExternalLink, FileText, Hash, LayoutPanelLeft, Mail, MessagesSquare, Minimize2, PencilLine, Play, Plus, Search, Send, Square, Undo2, X, MessageSquareText, ArrowUpRight, Archive, Download, Users, RotateCcw, Link2, Maximize2} from 'lucide-react'
import {name,addressed,member,current,blockers,Icon,StatusIcon,Avatar,useApp,RunDuration,Select,date,time,Empty,BusyButton,Markdown,CopyBtn,labels,sources,type Msg,type Task,type Project,type Status,messageOf} from './core'
import {allowMotion} from './motion'
import {StepMeter} from './tasks'
import {DeliveryLink} from './delivery'
import {phaseText,needsKey} from './core'
import {startTask,projectScope,resumeProject} from './start'
import {Receipt,ReplyQueue} from './round'
import {mentions} from './audience'

function toMarkdown(p:Project,task:Task){
  const text=['# '+task.code+' '+task.title,'','项目：'+p.name+(p.demo?'（本机演练）':''),'状态：'+labels[task.status],task.brief,'','## 步骤','',...task.steps.map(s=>'- ['+(s.output?'x':' ')+'] '+name(p,s.agent)+' '+s.note),'','## 交流记录','',
    ...p.messages.filter(m=>m.taskId===task.id).map(m=>'### '+name(p,m.from)+' → '+addressed(p,m)+' · '+new Date(m.at).toLocaleString('zh-CN')+'\n\n'+m.text+'\n')].join('\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}))
  a.download=task.code+'.md';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function TaskControls({t}:{t:Task}){
  const {p,show,act,report,data,select,confirmRuns}=useApp()
  const [detail,setDetail]=useState(false)
  const [menu,setMenu]=useState(false)
  const job=data.jobs.find(j=>j.taskId===t.id)
  const waiting=blockers(p,t)
  const scheduling=data.batches.some(x=>x.pid===p.id)
  const canRun=!scheduling&&!waiting.length&&!['done','review','working'].includes(t.status)
  const [starting,setStarting]=useState(false)
  const remaining=t.steps.slice(t.index)
  const scope=p.company&&t.depends&&canRun&&['todo','paused','error'].includes(t.status)?projectScope(p.tasks,t):null
  const previewAuto=confirmRuns||(!p.demo&&scope?.pending.some(task=>task.steps.some(s=>needsKey(member(p,s.agent)!.provider))))
  const firstPaid=p.demo?-1:remaining.findIndex(s=>needsKey(member(p,s.agent)!.provider))
  const go=async(auto=false)=>{
    if(confirmRuns){show({type:'run',id:t.id,auto});return}
    setStarting(true)
    try{await startTask(act,data.revision,t.id,auto)}finally{setStarting(false)}
  }
  const archive=async()=>{await act({type:'archive',taskId:t.id,archived:!t.archived});report(t.archived?'已恢复':'已归档，可在筛选中恢复');select()}
  return <div className="task-focus">
    <div className="line">
      <strong className="focus-title" title={t.title}>{t.title}</strong>
      {!t.archived&&canRun&&<Icon title="编辑未完成的步骤" onClick={()=>show({type:'edit',id:t.id})}><PencilLine/></Icon>}
      <span className="popup-anchor">
        <Icon title="任务选项" onClick={()=>setMenu(!menu)} aria-expanded={menu}><Ellipsis/></Icon>
        {menu&&<><button className="dismiss" aria-label="关闭选项" onClick={()=>setMenu(false)}/><span className="pop">
          {!t.archived&&canRun&&<button disabled={starting} onClick={()=>{show({type:'run',id:t.id});setMenu(false)}}><FileText/>预览运行范围</button>}
          <button onClick={()=>{toMarkdown(p,t);setMenu(false)}}><Download/>导出 Markdown</button>
          {!t.archived&&canRun&&!t.steps[t.index].plan&&!t.steps[t.index].review&&<button onClick={()=>{show({type:'note',id:t.id});setMenu(false)}}><FileText/>手动交付这一步</button>}
          {!t.archived&&['done','review'].includes(t.status)&&<button onClick={()=>{show({type:'rework',id:t.id});setMenu(false)}}><RotateCcw/>退回修改</button>}
          {!job&&!scheduling&&<BusyButton run={archive}><Archive/>{t.archived?'恢复':'归档'}</BusyButton>}
        </span></>}
      </span>
    </div>
    <div className="line task-state"><StatusIcon t={t}/><StepMeter t={t}/><button onClick={()=>setDetail(!detail)} className="plain" aria-expanded={detail}>{detail?'收起':'查看步骤'}<ChevronDown size={13}/></button></div>
    {!detail&&<div className="step-strip" aria-label="任务步骤">{t.steps.map((s,i)=><React.Fragment key={i}>
      {i>0&&<ChevronRight size={12}/>}<button className={s.output?'finished':t.index===i?'on':''} title={s.note||name(p,s.agent)} onClick={()=>s.output?show({type:'message',id:s.output}):setDetail(true)}>{s.output&&<Check size={11}/>}{s.review?'主管审核':name(p,s.agent)}</button>
    </React.Fragment>)}</div>}
    {waiting.map(dep=><button className="task-preview line" key={dep.id} onClick={()=>select(dep.id)}>等待 {dep.code} · {dep.title}<ArrowUpRight size={13}/></button>)}
    {scheduling&&!job&&!waiting.length&&t.depends&&['todo','paused'].includes(t.status)&&<small>正在等待主管调度</small>}
    {t.head&&<button className="task-preview line" onClick={()=>show({type:'preview',id:t.head})}><FileText size={14}/>预览当前文件 · v{t.versions}<ArrowUpRight size={13}/></button>}
    {t.proposed&&<button className="text-action" onClick={()=>show({type:'edit',id:t.id})}>负责人已拆解 · 检查和调整分工 →</button>}
    {detail&&<div className="steps-expand">
      {t.brief&&<p>{t.brief}</p>}
      {t.steps.map((s,i)=><button className={'line stage '+(i===t.index?'current':'')} key={i} disabled={!s.output} onClick={()=>show({type:'message',id:s.output})}>
        {s.output?<Check size={14}/>:<CircleDashed size={14}/>}<Avatar person={member(p,s.agent)} size={22}/><span>{name(p,s.agent)}{s.note?' · '+s.note:''}</span><div className="grow"/>{s.output&&<ArrowUpRight size={13}/>}
      </button>)}
      {!t.discussion&&<div className="line stage">{t.status==='done'?<Check size={14}/>:<CircleDashed size={14}/>}人工验收</div>}
    </div>}
    {t.archived?<BusyButton className="subtle" run={archive}>已归档 · 点击恢复</BusyButton>:<div className="line task-actions">
      {canRun&&<>
        {scope&&<div className="line project-resume">
          <BusyButton className="primary" disabled={starting||data.jobs.some(j=>p.tasks.some(task=>task.id===j.taskId))} run={async()=>{
            if(previewAuto){show({type:'dispatch',auto:true,id:t.id});return}
            setStarting(true)
            try{await resumeProject(act,data.revision,scope,p.demo)}finally{setStarting(false)}
          }}><Play size={13}/>{t.status==='error'?'重试并继续项目':'自动继续项目'}</BusyButton>
          <small>{scope.pending.length} 项 · 最多 {scope.limit} 次{previewAuto?' · 先预览':''}<br/>自动送审，每项可返工一次</small>
        </div>}
        <BusyButton className={scope?'secondary':'primary'} disabled={starting} run={()=>go()} title={'只执行当前一步 · '+name(p,current(t))}><Play size={13} fill="currentColor"/>{t.status==='error'?'重试':p.demo?'演练':'运行'} {name(p,current(t))}</BusyButton>
        {remaining.length>1&&<BusyButton className="secondary" disabled={starting} run={()=>go(true)} title={'仅执行本任务的剩余步骤 · '+remaining.map(s=>name(p,s.agent)).join(' → ')}>连续交接 · {remaining.length} 步</BusyButton>}
        {!t.steps[t.index].plan&&<Icon title="手动提交本步结果" onClick={()=>show({type:'note',id:t.id})}><FileText/></Icon>}
        {!confirmRuns&&firstPaid>=0&&<small className="run-cost">{firstPaid===0?'当前步骤使用 API':'连续交接包含 API 请求'}，可能收费</small>}
      </>}
      {job&&<><span className="line recording" role="status"><i className="live-dot"/>{job.phase?phaseText[job.phase]:'准备中'} · 第 {t.index+1} 步 · <RunDuration start={job.stepStart||job.start}/></span><div className="grow"/><BusyButton className="secondary" run={()=>act({type:'stop',taskId:t.id})}><Square size={12} fill="currentColor"/>{scheduling?'暂停全部':'暂停'}</BusyButton></>}
      {t.status==='review'&&!scheduling&&<BusyButton className="primary" run={async()=>{await act({type:'accept',taskId:t.id});report('已验收 '+t.code)}}><Check size={15}/>验收通过</BusyButton>}
      {!scheduling&&['review','done'].includes(t.status)&&<button className="secondary" onClick={()=>show({type:'rework',id:t.id})}><Undo2 size={14}/>{t.discussion?'继续讨论':'退回修改'}</button>}
      {t.status==='done'&&<button className="secondary" onClick={()=>toMarkdown(p,t)}><Download size={14}/>导出</button>}
    </div>}
  </div>
}
function Bubble({m,reply,focus}:{m:Msg,reply:(m:Msg)=>void,focus:boolean}){
  const {p,select,show,focusMessage}=useApp()
  const t=p.tasks.find(t=>t.id===m.taskId)
  const compact=['accepted','plan','started','stopped'].includes(m.kind)
  const error=m.kind==='error'||m.kind==='question'
  const expandable=m.text.length>320||m.text.split('\n').length>6
  const [more,setMore]=useState(false)
  if(compact)return <button className="event-note" onClick={()=>focus?show({type:'message',id:m.id}):select(m.taskId||undefined)}>{m.kind==='accepted'?<CircleCheckBig size={14}/>:<Clock3 size={13}/>}<span>{!focus&&t?t.code+' · ':''}{m.text}</span><time>{time(m.at)}</time></button>
  return <div className={'bubble '+(error?'notice':'')+(Date.now()-m.at<6000?' recent':'')+(focusMessage===m.id?' tracked':'')} id={'msg-'+m.id}>
    <button className="sender-face" tabIndex={m.from==='me'||m.from==='system'?-1:0} aria-label={name(p,m.from)} disabled={!member(p,m.from)} onClick={()=>show({type:'member',id:m.from})}><Avatar person={member(p,m.from)} me={m.from==='me'} size={33}/></button>
    <div className="msg-body">
      <div className="line msg-head">
        <b>{name(p,m.from)}</b>
        {m.to!=='all'&&<><ArrowRight size={13}/><span title={addressed(p,m)}>{addressed(p,m)}</span></>}
        <div className="grow"/>
        <time title={new Date(m.at).toLocaleString('zh-CN')}>{time(m.at)}</time>
      </div>
      {m.kind==='transfer'&&m.source&&<button className="text-action" onClick={()=>show({type:'preview',id:m.source})}>自动转交 · 查看原始交付<ArrowUpRight size={13}/></button>}
      {m.label&&m.provider&&<span className="tiny-tag">{m.label}</span>}
      {m.kind==='summary'&&<span className="tiny-tag">主管汇总 · {m.sourceIds?.length} 份回复</span>}
      {m.kind==='manual'&&<span className="tiny-tag">手动交付</span>}
      {expandable&&!more?<p className="clipped">{m.text.slice(0,320)}</p>:<Markdown text={m.text}/>}
      {expandable&&<button className="text-action" onClick={()=>setMore(!more)}>{more?'收起内容':'展开全文'}</button>}
      <Receipt m={m}/>
      <DeliveryLink m={m}/>
      <div className="line under">
        {!focus&&t?<button className="ticket" title={t.title} onClick={()=>select(t.id)}><span>{t.code}</span> {t.title}</button>:m.duration!==undefined&&<small title={m.model}>{m.example?'演练':m.model} · {(m.duration/1000).toFixed(1)}s</small>}
        {m.replyTo&&<button className="line round-link" onClick={()=>show({type:'round',id:m.replyTo,mid:m.kind==='summary'?'summary':m.from})}>本轮回复<ChevronRight size={12}/></button>}
        <div className="grow"/>
        <div className="line bubble-actions">
          <Icon title="引用这条消息" onClick={()=>reply(m)}><CornerUpLeft/></Icon>
          <Icon title="消息详情" onClick={()=>show({type:'message',id:m.id})}><Expand/></Icon>
        </div>
      </div>
    </div>
  </div>
}
const drafts=new Map<string,string>(),recipients=new Map<string,string|string[]>(),noteModes=new Set<string>()
function Composer({quote,reset}:{quote?:Msg,reset:()=>void}){
  const {p,pair,task,act,show,report,data}=useApp()
  const key=p.id+(task?.id||pair?.join(',')||'team')
  const [text,set]=useState(drafts.get(key)||'')
  const [to,chooseTo]=useState(recipients.get(key)||'')
  function setTo(id:string|string[]){approve('');recipients.set(key,id);chooseTo(id)}
  const [note,setNote]=useState(noteModes.has(key))
  const {prefix,ids,error}=mentions(p.members,text)
  const choosing=Array.isArray(to)&&!prefix
  const picked=prefix?ids:choosing?to:null
  const fallback=pair?.[0]||(task&&task.index<task.steps.length?current(task):'all')
  const target=picked?(picked.length===1?picked[0]:'group'):(typeof to==='string'&&to)||fallback
  const all=target==='all',multiple=all||target==='group'
  const actors=all?p.members:p.members.filter(a=>picked?picked.includes(a.id):a.id===target)
  const stale=!actors.length||picked&&!all&&actors.length!==picked.length
  const problem=error||(choosing&&to.length<2?'请至少选择两位成员':stale?'请重新选择收件人':'')
  const unknown=!!problem
  const actor=actors[0]
  const paid=!p.demo&&actors.some(a=>!['codex','antigravity'].includes(a.provider))
  const [approval,approve]=useState('')
  const waiting=data.chats?.some(j=>j.pid===p.id)
  const [pending,setPending]=useState(false)
  const ref=useRef<HTMLTextAreaElement>(null)
  const put=(txt:string)=>{set(txt);drafts.set(key,txt);approve('')}
  useLayoutEffect(()=>{
    if(!ref.current)return
    ref.current.style.height='auto'
    ref.current.style.height=Math.min(140,ref.current.scrollHeight)+'px'
  },[text])
  useEffect(()=>{if(quote)ref.current?.focus()},[quote])
  const outgoing=(quote?'> '+name(p,quote.from)+'：'+quote.text.replace(/\s+/g,' ').slice(0,500)+'\n\n':'')+text.trim()
  const roster=actors.map(a=>[a.id,a.provider,a.model])
  const stamp=JSON.stringify([target,roster,outgoing,note,task?.id])
  const reviewing=stamp===approval
  async function send(confirmed=false){
    if(!text.trim()||pending||(!note&&waiting))return
    if(unknown||!actor){report(problem||'请重新选择收件人');return}
    if(!note&&!p.demo&&(paid||multiple)&&!(confirmed&&reviewing)){approve(stamp);return}
    approve('')
    setPending(true)
    try{
      await act({type:note?'note':'teamChat',taskId:task?.id,to:target,targets:target==='group'?actors.map(a=>a.id):undefined,text:outgoing,provider:actor.provider,roster,confirm:!note})
      put('');reset()
      if(note)report(task?'补充要求已保存，后续步骤可读取':'已保存留言，本次不请求回复')
    }catch(e){report(messageOf(e))}finally{setPending(false)}
  }
  if(task?.archived)return null
  return <div className="composer-wrap"><div className="composer">
    {quote&&<div className="line quote"><span>{name(p,quote.from)} · {quote.text}</span><Icon title="取消引用" onClick={reset}><X/></Icon></div>}
    <textarea ref={ref} aria-label="输入消息" maxLength={7400} rows={1} disabled={pending} value={text} placeholder={note?'仅保存留言，不请求回复…':all?'发消息给全体成员…':choosing?'发消息给指定成员…':'发消息给 '+(actor?.name||'主管')+'…'} onChange={e=>put(e.target.value)}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void send()}}}/>
    {choosing&&!reviewing&&<div className="pick-many" role="group" aria-label="选择多位成员">{p.members.map(a=>
      <label key={a.id} title={a.name+' · '+sources[a.provider].service}>
        <input type="checkbox" checked={to.includes(a.id)} disabled={pending} onChange={e=>setTo(e.target.checked?[...to,a.id]:to.filter(id=>id!==a.id))}/>
        <Avatar person={a} size={18}/><span>{a.name}</span>
      </label>)}</div>}
    {reviewing&&<section className="broadcast-check" aria-label="确认收件人">
      <b>{all?'发送给全体成员':multiple?'发送给指定成员':'确认发送'} · 最多 {actors.length} 次调用</b>
      <div>{actors.map(a=><div className="line" key={a.id}><Avatar person={a} size={18}/>{a.name}<small>{sources[a.provider].service}</small></div>)}</div>
      <small>附成员职责、当前任务说明和最多 8 条相关消息，不附文件。{!all?'团队频道内可见。':''}{paid?'API 可能收费。':''}</small>
      <div className="line"><button className="secondary" disabled={pending||waiting} onClick={()=>void send(true)}>确认发送</button><button className="plain" onClick={()=>approve('')}>取消</button></div>
    </section>}
    <div className="line team-mode"><small title="附同一频道最近 8 条相关消息，不附文件">{unknown?problem:note?'不调用模型':waiting?'等待当前回复…':p.demo?'本机演练':multiple?actors.length+' 人 · 最多 '+actors.length+' 次'+(paid?' · 含 API':''):actor?actor.name+' · '+sources[actor.provider].service+(paid?' · 可能收费':' · 1 次'):''}</small>
      <label><input type="checkbox" disabled={pending} checked={note} onChange={e=>{approve('');if(e.target.checked)noteModes.add(key);else noteModes.delete(key);setNote(e.target.checked)}}/>仅留言</label></div>
    <div className="line composer-row">
      <label className="to" title="选择收件人，也可在开头连续输入 @成员名">
        <AtSign size={15}/><span>{choosing||target==='group'&&!error?'指定 '+actors.length+' 人':unknown?'选择收件人':name(p,target)}</span>
        <select aria-label="收件人" disabled={pending} value={choosing?'group':unknown?'':target} onChange={e=>{
          if(prefix)put(text.slice(prefix.length))
          setTo(e.target.value==='group'?[]:e.target.value)
        }}><option value="">{unknown?'请选择收件人':'默认收件人'}</option><option value="all">全体成员</option>
          {(p.members.length>2||target==='group'||choosing)&&<option value="group">指定多人…</option>}
          {p.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select>
      </label>
      <button className="plain start-talk" disabled={unknown} onClick={()=>show({type:'discussion',text:outgoing,mid:multiple?undefined:target})} title="设置成员轮流回应，运行前需确认"><MessagesSquare size={15}/>发起讨论</button>
      <div className="grow"/>
      <Icon title={note?'保存留言':'发送并请求回复'} className="send" disabled={unknown||reviewing||!text.trim()||pending||(!note&&waiting)} onClick={()=>void send()}><ArrowUp/></Icon>
    </div>
  </div></div>
}
export function ChatPanel({collapse}:{collapse:()=>void}){
  const {data,p,view,task,pair,select,go,show,seen,link,focusMessage,replaying}=useApp()
  const list=useRef<HTMLDivElement>(null)
  const [q,setQ]=useState('')
  const [filter,setFilter]=useState(false)
  const [quote,setQuote]=useState<Msg>()
  const [down,setDown]=useState(false)
  const [max,setMax]=useState(60)
  const [focusAt,setFocusAt]=useState<number>()
  const anchored=useRef(true)
  const key=p.id+(task?.id||pair?.join('.')||'')
  const messages=useMemo(()=>{
    const excluded=new Set(p.tasks.filter(t=>t.archived).map(t=>t.id))
    return p.messages.filter(m=>task?m.taskId===task.id:(!m.taskId||!excluded.has(m.taskId))&&(!pair||pair.includes(m.from)&&pair.includes(m.to)||m.from==='me'&&(m.recipients?.some(id=>pair.includes(id))||pair.includes(m.recipient||m.to))||m.to==='me'&&pair.includes(m.from))).filter(m=>{
      if(!q)return true
      const t=p.tasks.find(t=>t.id===m.taskId)
      return [m.text,name(p,m.from),addressed(p,m),t?.title,t?.code].join(' ').toLowerCase().includes(q.toLowerCase())
    })
  },[p,task,pair,q])
  const activeChat=data.chats?.find(j=>j.pid===p.id)
  const showQueue=activeChat&&messages.slice(-max).some(m=>m.id===activeChat.messageId)
  const last=messages.at(-1)?.id
  const bottom=()=>{const box=list.current;if(box){box.scrollTop=box.scrollHeight;anchored.current=true;setDown(false)}}
  useLayoutEffect(()=>{setQuote(undefined);setFilter(false);setQ('');setMax(60);bottom()},[key])
  useLayoutEffect(()=>{if(anchored.current)bottom();else setDown(true)},[last,activeChat?.messageId,activeChat?.attempt,showQueue])
  useLayoutEffect(()=>{if(focusAt!==undefined&&list.current){list.current.scrollTop=list.current.scrollHeight-focusAt;setFocusAt(undefined)}},[focusAt])
  useEffect(()=>{if(!task&&!pair&&!q&&anchored.current)seen()},[last,task,pair,q])
  // Follow a replay in the transcript until the reader takes control of scrolling.
  const savedPlace=useRef<{scope:string,y:number,pinned:boolean,detached:boolean}|undefined>(undefined)
  const detach=()=>{if(savedPlace.current)savedPlace.current.detached=true}
  useLayoutEffect(()=>{
    const box=list.current
    if(!box)return
    const old=savedPlace.current
    if(!replaying||q||!focusMessage){
      if(old&&!old.detached&&old.scope===key&&!q){
        box.scrollTo({top:old.pinned?box.scrollHeight:old.y,behavior:'instant'})
        anchored.current=old.pinned
        setDown(!old.pinned)
      }
      savedPlace.current=undefined
      return
    }
    if(old?.detached)return
    const row=document.getElementById('msg-'+focusMessage)
    if(!row||!box.contains(row))return
    if(!old)savedPlace.current={scope:key,y:box.scrollTop,pinned:anchored.current,detached:false}
    const top=box.getBoundingClientRect().top
    const r=row.getBoundingClientRect()
    const y=box.scrollTop+r.top-top-Math.max(12,(box.clientHeight-r.height)*.36)
    const smooth=allowMotion()&&Math.abs(y-box.scrollTop)<box.clientHeight*1.6
    box.scrollTo({top:y,behavior:smooth?'smooth':'instant'})
  },[replaying,focusMessage,key,q])
  const header=task?task.code:pair?'成员对话':'团队消息'
  return <aside className={'right-panel '+(view==='chat'?'chat-main':'')}>
    <div className="pane-heading line">
      {task||pair?<Icon title="返回团队消息" onClick={()=>select()}><ChevronLeft/></Icon>:<MessagesSquare size={18}/>}
      <h2>{header}</h2>
      {task?.discussion&&<span className="tiny-tag">讨论</span>}
      {!task&&!pair&&<span className="count">{messages.length}</span>}
      <div className="grow"/>
      <Icon title="搜索消息" className={filter?'selected-text':''} onClick={()=>{setFilter(!filter);setQ('')}}><Search/></Icon>
      <Icon title={view==='chat'?'返回工作台':'展开团队消息'} onClick={()=>go(view==='chat'?'overview':'chat')}>{view==='chat'?<Minimize2/>:<Maximize2/>}</Icon>
      <Icon title="收起聊天" onClick={collapse}><PanelRightClose/></Icon>
    </div>
    {filter&&<div className="message-search"><label className="query"><Search size={15}/><input autoFocus aria-label="搜索消息、编号或成员" placeholder="搜索消息、编号或成员" value={q} onChange={e=>setQ(e.target.value)}/><Icon title="关闭搜索" onClick={()=>{setFilter(false);setQ('')}}><X/></Icon></label></div>}
    {task&&<TaskControls key={task.id} t={task}/>}
    {pair&&<div className="line filtered-pair">{pair.map(mid=><span key={mid} className="line"><Avatar size={22} person={member(p,mid)}/>{name(p,mid)}</span>)}<div className="grow"/><span className="muted">{messages.length} 条</span><Icon title="清除连线筛选" onClick={()=>link([])}><X/></Icon></div>}
    <div className="message-space">
      <div className="message-list" ref={list} onWheel={detach} onPointerDown={detach} onKeyDown={e=>{if(['ArrowUp','ArrowDown','PageDown','PageUp','Home','End'].includes(e.key))detach()}} onScroll={e=>{const b=e.currentTarget;anchored.current=b.scrollHeight-b.scrollTop-b.clientHeight<48;setDown(!anchored.current);if(anchored.current&&!task&&!pair&&!q)seen()}}>
        {messages.length>max&&<button className="more" onClick={()=>{const b=list.current!;setFocusAt(b.scrollHeight-b.scrollTop);setMax(max+60)}}>加载之前的消息</button>}
        {messages.slice(-max).map((m,i,rows)=><div key={m.id}>
          {(i===0||new Date(m.at).toDateString()!==new Date(rows[i-1].at).toDateString())&&<div className="day"><span>{new Date().toDateString()===new Date(m.at).toDateString()?'今天':new Date(m.at).toLocaleDateString('zh-CN')}</span></div>}
          <Bubble m={m} reply={setQuote} focus={!!task}/>
        </div>)}
        {activeChat&&showQueue&&<ReplyQueue job={activeChat}/>}
        {!messages.length&&<Empty title={q?'没找到匹配的对话':'这里会记录团队的沟通'} desc={!q?'运行任务后，每一步的提问、交付和验收都会同步出现。':undefined}>
          {!q&&<button className="secondary" onClick={()=>show({type:'discussion'})}>发起讨论</button>}
        </Empty>}
      </div>
      {down&&<Icon title="跳到最新消息" className="jump" onClick={()=>{detach();bottom()}}><ArrowDown/></Icon>}
    </div>
    {activeChat&&(!showQueue||down)&&<ReplyQueue job={activeChat} compact/>}
    <Composer key={key} quote={quote} reset={()=>{setQuote(undefined);bottom()}}/>
  </aside>
}
export function Discussions(){
  const {p,task,pair,link,select,show}=useApp()
  const [q,set]=useState('')
  const list=p.tasks.filter(t=>!t.archived&&(t.code+' '+t.title).toLowerCase().includes(q.toLowerCase())).sort((a,b)=>b.updated-a.updated)
  return <section className="threads">
      <div className="line"><h2>团队对话</h2><div className="grow"/><Icon title="新建讨论" onClick={()=>show({type:'discussion'})}><Plus/></Icon></div>
    <label className="query"><Search size={15}/><input value={q} placeholder="搜索讨论和任务" onChange={e=>set(e.target.value)}/></label>
    <button onClick={()=>select()} className={'thread-item '+(!task&&!pair?'selected':'')}><Hash size={16}/>项目频道</button>
    {(['讨论','任务'] as const).map((section,i)=><div key={section}>
      <h4>{section}</h4>
      {list.filter(t=>t.discussion===(i===0)).map(t=><button key={t.id} className={'thread-item '+(task?.id===t.id?'selected':'')} onClick={()=>select(t.id)} title={t.title}><StatusIcon text={false} t={t}/><span>{t.title}</span></button>)}
      {!list.some(t=>t.discussion===(i===0))&&<small className="muted">暂无{section}</small>}
    </div>)}
  </section>
}

