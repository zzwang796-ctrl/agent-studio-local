import React,{useLayoutEffect,useRef,useState} from 'react'
import {ArrowRight,Check,ChevronRight,CircleAlert,Clock3,Copy,Files,MessageSquareText,RotateCcw,Square,Users} from 'lucide-react'
import {Avatar,BusyButton,CopyBtn,Empty,Markdown,RunDuration,date,member,name,needsKey,sources,useApp,type ChatJob,type DialogState,type Member,type Msg} from './core'

const phaseText:Record<string,string>={queued:'排队中',sent:'已发送',read:'准备回复',thinking:'正在思考',reconnecting:'正在重连',finalizing:'整理回复',done:'已回复',failed:'未回复',stopped:'已停止'}
function recipients(m:Msg){return m.recipients||[m.recipient||m.to]}
export function phaseName(state:string,summary=false){return summary&&state==='thinking'?'正在汇总':phaseText[state]||'准备中'}
export function ThinkingDots(){
  return <i className="thinking-dots" aria-hidden="true"><i/><i/><i/></i>
}
function Stop({job,id,compact=false}:{job:ChatJob,id?:string,compact?:boolean}){
  const {act,p}=useApp()
  const label=id?'停止 '+name(p,id)+' 的回复':job.mode==='summary'?'停止汇总':Object.keys(job.phases).length>1?'全部停止':'停止回复'
  return <BusyButton className={compact?'icon stop-one':'plain stop-reply'} title={label} aria-label={label} run={()=>act({type:'stopChat',messageId:job.messageId,attempt:job.attempt,memberId:id})}><Square size={12}/>{!compact&&label}</BusyButton>
}
export function ReplyQueue({job,compact=false}:{job:ChatJob,compact?:boolean}){
  const {p,show}=useApp()
  const ids=Object.keys(job.phases),summary=job.mode==='summary'
  const open=()=>show({type:'round',id:job.messageId,mid:summary?'summary':undefined})
  if(compact)return <div className="line reply-strip">
    <button className="line" onClick={open} title="查看本轮回复">{ids.slice(0,3).map(id=><Avatar key={id} person={member(p,id)} size={21}/>)}
      <span>{summary?'主管正在汇总':ids.length+' 人待回复'} · 查看进度</span><ChevronRight size={13}/>
    </button><div className="grow"/><Stop job={job}/>
  </div>
  return <section className="reply-queue" aria-label="成员回复进度">
    {ids.map(id=><div key={id} className={'line pending-agent '+job.phases[id]}>
      <Avatar person={member(p,id)} size={30}/><b>{name(p,id)}</b>
      <span>{phaseName(job.phases[id],summary)}</span>
      {job.phases[id]!=='queued'&&<ThinkingDots/>}
      <div className="grow"/>
      {job.starts[id]&&<small><RunDuration start={job.starts[id]}/></small>}
      {ids.length>1&&<Stop job={job} id={id} compact/>}
    </div>)}
    <div className="line queue-actions"><button className="plain" onClick={open}>本轮回复<ChevronRight size={13}/></button>
      <div className="grow"/><Stop job={job}/>
    </div>
  </section>
}

export function Receipt({m}:{m:Msg}){
  const {data,p,act,show}=useApp()
  if(m.delivery){
    const job=data.chats?.find(j=>j.messageId===m.id)
    const status=job&&job.mode!=='summary'?job.phase:m.delivery
    const summary=m.summary
    const count=m.answered?.length||0,failed=m.failures?.length||0
    const waiting=job&&job.mode!=='summary'?Object.keys(job.phases).length:0
    const stopped=(m.recipients?.length||0)-count-failed-waiting
    const single=!m.recipients
    return <div className="team-status">
      <div className="line receipt-row">
        <span role="status">{single?(m.to==='all'?name(p,m.recipient||'')+' · ':'')+phaseName(status):
          (m.to==='group'?'指定成员':'全体成员')+' · '+count+'/'+m.recipients!.length+' 已回复'+(failed?' · '+failed+' 未回复':'')+(stopped>0?' · '+stopped+' 已停止':'')}</span>
        {(!single||status==='failed'||status==='stopped')&&<button className="line round-link" onClick={()=>show({type:'round',id:m.id})}>{single?'查看并补发':'本轮回复'}<ChevronRight size={12}/></button>}
      </div>
      {m.failure&&<div className="reply-error">{m.failure}</div>}
      {m.failures?.map(f=><button className="reply-error" key={f.id} onClick={()=>show({type:'round',id:m.id,mid:f.id})}>{name(p,f.id)} · {f.reason}</button>)}
      {summary&&['failed','stopped'].includes(summary.status)&&<button className="reply-error" onClick={()=>show({type:'round',id:m.id,mid:'summary'})}>主管汇总{summary.status==='failed'?'失败':'已停止'} · 查看详情</button>}
    </div>
  }
  const offer=m.offer
  if(!offer)return null
  const k=offer.provider
  return <section className="team-offer">
    <b>{k?'邀请 '+sources[k].name+' 加入团队':'主管分工建议'}</b>
    {offer.tasks?.map((r,i)=><div key={i}><strong>{name(p,r.owner)}</strong> · {r.title}{r.brief&&<p>{r.brief}</p>}</div>)}
    {offer.status==='pending'?<>
      <small>{k?'仅添加成员，调用时使用 '+sources[k].service:'确认后生成待办任务，执行需另行确认'}</small>
      <div className="line">{[true,false].map(approve=><BusyButton key={String(approve)} className={approve?'secondary':'plain'} run={()=>act({type:'decideOffer',messageId:m.id,approve})}>{approve?k?'确认加入':'创建任务':'拒绝'}</BusyButton>)}</div>
    </>:<small>{offer.status==='approved'?k?'已加入团队':'已创建任务':'已拒绝'}</small>}
  </section>
}

type Review={messageId:string,summary:boolean,agents:Member[],attempt:number,sourceIds:string[]}
function Confirmation({review,cancel,selected}:{review:Review,cancel:()=>void,selected:(id:string)=>void}){
  const {p,act}=useApp()
  const {summary,agents,attempt,sourceIds}=review
  const paid=!p.demo&&agents.some(a=>needsKey(a.provider))
  const original=p.messages.find(m=>m.id===review.messageId)
  const newRecipient=summary&&original&&!recipients(original).includes(agents[0].id)
  return <div className="round-confirm" aria-label={summary?'确认汇总':'确认补发'}>
    <b>{summary?'请主管汇总 '+sourceIds.length+' 份回复':'仅补发给以下 '+agents.length+' 位成员'}</b>
    <div className="round-targets">{agents.map(a=><div className="line" key={a.id}>
      <Avatar person={a} size={19}/><strong>{a.name}</strong><small>{p.demo?'本机演练':sources[a.provider].service+' · '+(a.model||'CLI 默认')}</small></div>)}</div>
    <small>{newRecipient&&<strong>主管不在原收件人中，确认后会收到本轮内容。</strong>}
      {summary?'仅附原问题和已收到的公开回复，每份最多 3,000 字。':'沿用原问题及发送前最多 8 条相关消息，附当前任务说明和成员职责。'}
      {p.demo?'本机演练，不调用模型。':'最多调用 '+agents.length+' 次。'}{paid&&<strong>API 可能收费。</strong>}</small>
    <div className="line"><button className="plain" onClick={cancel}>取消</button>
      <BusyButton className="primary" run={async()=>{
        await act({type:summary?'summarizeChat':'retryChat',attempt,messageId:review.messageId,targets:agents.map(a=>a.id),roster:agents.map(a=>[a.id,a.provider,a.model]),sourceIds,confirm:true})
        selected(summary?'summary':agents.length===1?agents[0].id:'all')
      }}>{summary?'确认汇总':'确认补发'}<ArrowRight size={14}/></BusyButton>
    </div>
  </div>
}

export function Round({d}:{d:DialogState}){
  const {data,p,report}=useApp()
  const [choice,choose]=useState(d.mid||'all')
  const [review,setReview]=useState<Review>()
  const [expanded,expand]=useState(false)
  const nav=useRef<HTMLElement>(null)
  useLayoutEffect(()=>{
    const bar=nav.current
    if(!bar)return
    // The dialog becomes visible after mount. The member rail also changes axis on narrow screens.
    const observer=new ResizeObserver(()=>{
      bar.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
    })
    observer.observe(bar)
    return ()=>observer.disconnect()
  },[choice])
  const root=p.messages.find(x=>x.id===d.id&&x.kind==='chat')
  if(!root)return <Empty title="找不到本轮提问"/>
  const task=p.tasks.find(t=>t.id===root.taskId)
  const ids=recipients(root)
  const replies=p.messages.filter(m=>m.replyTo===root.id&&m.kind==='answer'&&ids.includes(m.from))
  const sourceIds=replies.map(m=>m.id)
  const answers=new Map(replies.map(x=>[x.from,x]))
  const missing=ids.filter(id=>!answers.has(id))
  const leader=p.company?.lead||p.members[0].id
  const previous=p.messages.findLast(m=>m.replyTo===root.id&&m.kind==='summary')
  const current=previous&&JSON.stringify(previous.sourceIds)===JSON.stringify(sourceIds)
  const projectJob=data.chats?.find(j=>j.pid===p.id)
  const job=projectJob?.messageId===root.id?projectJob:undefined
  const busy=!!projectJob||p.tasks.some(t=>t.status==='working')||data.batches.some(b=>b.pid===p.id)
  const blocked=busy||task?.archived||p.archived
  const view=(id:string)=>{choose(id);setReview(undefined)}
  const ask=(summary:boolean,targets:string[])=>{
    const agents=targets.map(id=>member(p,id)).filter((m):m is Member=>!!m)
    if(!agents.length||agents.length!==targets.length){report('成员已变化，请检查团队设置');return}
    setReview({messageId:root.id,summary,agents,attempt:root.attempt||0,sourceIds})
  }
  const rows=ids.map(id=>{
    const answer=answers.get(id)
    const error=root.failures?.find(f=>f.id===id)?.reason||(!answer?root.failure:undefined)
    const phase=job?.mode!=='summary'&&job?.phases[id]
    const status=answer?'已回复':phase?phaseName(phase):error?'未回复':'已停止'
    return {id,who:id,answer,error,phase,status,summary:false}
  })
  const phase=job?.mode==='summary'&&job.phases[leader]
  const problem=root.summary?.failure
  if(previous||root.summary||phase)rows.unshift({id:'summary',who:previous?.from||leader,answer:previous,error:problem,phase,
    status:phase?phaseName(phase,true):problem?'汇总失败':root.summary?.status==='stopped'?'已停止':current?'已汇总':'有新回复',summary:true})
  const visible=choice==='all'?rows:rows.filter(r=>r.id===choice)
  const copy=async()=>{
    const contents=['# '+root.text,...rows.map(r=>'## '+(r.summary?'主管汇总 · ':'')+name(p,r.who)+'\n\n'+(r.answer?.text||r.error||r.status))].join('\n\n')
    try{await navigator.clipboard.writeText(contents);report('已复制本轮提问和回复')}catch{report('无法访问剪贴板，请选中文本后复制')}
  }
  const long=root.text.length>95||root.text.split('\n').length>2
  return <>
    <div className="round-question">
      <div className="line"><small>{task?task.code+' · ':''}我 · {date(root.at)}</small>
        {long&&<button className="text-action" aria-expanded={expanded} onClick={()=>expand(!expanded)}>{expanded?'收起':'展开提问'}</button>}
        <div className="grow"/>
        <span role="status">{answers.size} / {ids.length} 已回复</span>
        <div className="round-meter" aria-hidden>{ids.map(id=><i key={id} className={answers.has(id)?'answered':''}/>)}</div>
      </div>
      <div className="round-text" key={String(expanded)}><p className={long&&!expanded?'clipped':''}>{root.text}</p></div>
    </div>
    <div className="round-main">
      <nav ref={nav} aria-label="筛选本轮回复">
        <button className="line" aria-pressed={choice==='all'} onClick={()=>view('all')}><Users size={17}/>全部回复</button>
        {rows.map(r=><button key={r.id} className="line" title={r.summary?'主管汇总':name(p,r.who)} aria-pressed={choice===r.id} onClick={()=>view(r.id)}>
          {r.summary?<Files size={19}/>:<Avatar person={member(p,r.who)} size={24}/>}
          <span><b>{r.summary?'主管汇总':name(p,r.who)}</b><small>{r.status}</small></span>
          {r.phase?<ThinkingDots/>:r.error?<CircleAlert size={14} className="danger"/>:r.answer?<Check size={14}/>:<Clock3 size={13}/>}
        </button>)}
      </nav>
      <div className="round-answers" key={choice} tabIndex={0} aria-label="回复内容">
        {root.to==='all'&&root.recipient&&!root.recipients&&<small className="round-outdated">这条旧版消息只向 {name(p,root.recipient)} 请求了回复。要邀请全体成员，请重新提问。</small>}
        {visible.map(({id,who,answer,error,phase,status,summary})=><article key={id}>
          <div className="line round-head">
            <Avatar person={member(p,who)} size={29}/><b>{name(p,who)}</b>
            {summary&&<span className="tiny-tag">主管汇总 · {answer?.sourceIds?.length||replies.length} 份</span>}
            <div className="grow"/>{answer&&<><small>{date(answer.at)}</small><CopyBtn text={answer.text}/></>}
          </div>
          {phase&&job?<div className="line round-pending"><ThinkingDots/><span role="status">{status}</span>
            {job.starts[who]&&<RunDuration start={job.starts[who]}/>}<div className="grow"/>{Object.keys(job.phases).length>1&&<Stop job={job} id={who} compact/>}</div>:
          (error||!answer||summary&&root.summary?.status==='stopped')&&<div className="line round-missing">
            <span className={error?'danger':''}>{error||(summary?'已停止汇总':'已停止回复')}</span>
            {!summary&&!review&&missing.length>1&&<button className="plain" disabled={blocked} onClick={()=>ask(false,[who])}><RotateCcw size={13}/>仅补发给这位</button>}
          </div>}
          {summary&&previous&&!current&&<small className="round-outdated">上次汇总后收到了新回复，可重新汇总。</small>}
          {answer&&<>
            <Markdown text={answer.text}/>
            {answer.duration!==undefined&&<small className="round-model">{answer.example?'演练':answer.model} · {(answer.duration/1000).toFixed(1)} 秒</small>}
            <Receipt m={answer}/>
          </>}
        </article>)}
      </div>
    </div>
    <footer className="round-footer">
      {review?<Confirmation review={review} cancel={()=>setReview(undefined)} selected={view}/>:<>
        <button className="plain round-copy" onClick={copy}><Copy size={14}/>复制本轮</button>
        <div className="grow"/>
        {job?<Stop job={job}/>:<>
          {missing.length>0&&<button className="secondary" disabled={blocked} onClick={()=>ask(false,missing)}><RotateCcw size={14}/>{ids.length===1?'重新发送':'补发未回复 · '+missing.length}</button>}
          {answers.size>=2&&!current&&<button className="primary" disabled={blocked} onClick={()=>ask(true,[leader])}><MessageSquareText size={15}/>{previous?'重新汇总':'请主管汇总'}</button>}
          {current&&choice!=='summary'&&<button className="secondary" onClick={()=>view('summary')}>查看汇总<ChevronRight size={14}/></button>}
          {blocked&&<small>{task?.archived||p.archived?'已归档':'项目运行中'}</small>}
        </>}
      </>}
    </footer>
  </>
}
