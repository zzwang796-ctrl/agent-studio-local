import {useState,useMemo,useEffect} from 'react'
import {ArrowRightLeft,Expand,Minimize2,Workflow,Play,History,FlaskConical,MessageSquare,X,ChevronRight} from 'lucide-react'
import {useApp,useWidth,Avatar,name,member,Icon,current,active,Empty,phaseText,type Project,type Task,type Msg} from './core'
import {createRoutes,networkLayout} from './networkGeometry'
import {Caption,PlayControls,useRelay} from './relay'
import {phaseName} from './round'
type Edge={a:string,b:string,items:Msg[],planned:boolean}
export function connections(p:Project,task?:Task){
  const edges=new Map<string,Edge>()
  const add=(a:string,b:string,x?:Msg)=>{
    if(a===b||!member(p,a)||!member(p,b))return
    const key=[a,b].sort().join(' ')
    const edge=edges.get(key)||{a,b,items:[],planned:true}
    if(x){edge.a=a;edge.b=b;edge.items.push(x);edge.planned=false}
    edges.set(key,edge)
  }
  const rows=task?[task]:active(p).filter(t=>t.status!=='done')
  for(const t of rows){
    for(let i=1;i<t.steps.length;i++)add(t.steps[i-1].agent,t.steps[i].agent)
    for(const id of t.depends||[]){
      const prev=p.tasks.find(task=>task.id===id)
      if(prev)add(prev.steps[0].agent,t.steps[0].agent)
    }
  }
  for(const x of p.messages)if((!task||x.taskId===task.id)&&(!x.taskId||!p.tasks.find(t=>t.id===x.taskId)?.archived))add(x.from,x.to,x)
  return [...edges.values()]
}
function edgeKey(a:string,b:string){return [a,b].sort().join(',')}

export function NetworkMap({wide=false}:{wide?:boolean}){
  const {p,pair,link,go,task,select,show,data}=useApp()
  const [ref,w]=useWidth<HTMLDivElement>()
  const [hover,setHover]=useState('')
  const [hoverEdge,setHoverEdge]=useState('')
  const [keyboard,setKeyboard]=useState('')
  const people=p.members
  const grid=networkLayout(people.length,w,wide)
  const {points,width,height,h,compact}=grid
  const routes=createRoutes(grid)
  const edges=useMemo(()=>connections(p,task),[p,task])
  const tasks=active(p)
  const sampleTarget=tasks.find(t=>t.status==='paused'||t.status==='todo')
  const working=task?.status==='working'?task:p.tasks.find(t=>t.status==='working')
  const job=data.jobs.find(j=>j.taskId===working?.id)
  const next=working?.steps[working.index+1]
  const chat=data.chats?.find(j=>j.pid===p.id&&(!task||p.messages.some(m=>m.id===j.messageId&&m.taskId===task.id)))
  const question=chat&&p.messages.find(m=>m.id===chat.messageId)
  const summarizing=chat?.mode==='summary'
  const leader=summarizing?people.findIndex(m=>chat.phases[m.id]):-1
  const sources=summarizing?p.messages.filter(m=>m.kind==='answer'&&m.replyTo===chat.messageId).map(m=>m.from):[]
  const openRound=()=>chat&&show({type:'round',id:chat.messageId,mid:summarizing?'summary':undefined})
  const chosen=pair?edgeKey(pair[0],pair[1]):''
  const scope=[p.id,task?.id,chosen].join(':')
  const history=useMemo(()=>{
    const selected=new Set(edges.filter(e=>!chosen||edgeKey(e.a,e.b)===chosen).flatMap(e=>e.items))
    return p.messages.filter(m=>selected.has(m))
  },[edges,chosen,p])
  const player=useRelay(history,scope,!!working||!!chat)
  const {clip,signal}=player
  const moving=signal?edgeKey(signal.from,signal.to):''
  const reviewing=hoverEdge||keyboard
  const recent=edges.find(e=>edgeKey(e.a,e.b)===reviewing)?.items.at(-1)
  const activeKey=moving||reviewing||chosen
  const groups=edges.map(e=>{
    const key=edgeKey(e.a,e.b)
    const transfer=!!signal&&key===moving
    const a=transfer?signal.from:e.a,b=transfer?signal.to:e.b
    const i=people.findIndex(x=>x.id===a),j=people.findIndex(x=>x.id===b)
    const route=routes(i,j,e.items.length)
    const hot=key===activeKey||!!(hover&&[a,b].includes(hover)&&!moving)
    const dim=!!(activeKey||hover)&&!hot
    const reverse=!transfer&&e.items.some(m=>m.from===b)
    return {...e,...route,a,b,key,sel:key===chosen,hot,dim,transfer,reverse}
  })
  const focus=groups.find(e=>e.key===activeKey)
  const clear=()=>{setHover('');setHoverEdge('');setKeyboard('')}
  useEffect(clear,[scope,!!clip])
  const openPair=(ids:string[])=>{clear();player.end();link(ids)}
  const label=clip?(clip.finished?'回放结束':clip.playing?'消息回放':'回放暂停'):'协作网络'
  return <section aria-label="协作网络" className={'map'+(wide?' wide':'')+(clip?' replaying':'')+(clip&&!clip.playing?' paused':'')+(clip?.finished?' finished':'')}>
    <div className="map-top line">
      <span className="section-title">{clip?<History size={16}/>:<Workflow size={16}/>}{label}</span>
      {!clip&&(pair?<button className="pill" onClick={()=>openPair([])} aria-label="清除连线筛选">成员对话<X size={12}/></button>:task?<button className="pill" onClick={()=>select()}>{task.code}<X size={12}/></button>:!p.demo&&p.members.every(m=>m.provider==='codex')?<button className="pill" onClick={()=>show({type:'settings'})}>共享 Codex 订阅</button>:null)}
      <div className="grow"/>
      {clip?<PlayControls player={player}/>:<>
        {p.demo&&!p.company&&!pair&&!task&&sampleTarget&&!working&&!chat&&<button className="plain map-demo" onClick={()=>show({type:'run',id:sampleTarget.id,auto:true})} title="在演示项目里执行交接" aria-label="演练交接"><FlaskConical size={14}/><span>演练交接</span></button>}
        {!!history.length&&!working&&!chat&&<button className="plain play-history" aria-label="回放消息" title={'按时间顺序回放 '+history.length+' 条成员消息'} onClick={player.start}><Play size={13}/><span>回放消息</span></button>}
        <Icon title={wide?'返回总览':'放大协作网络'} onClick={()=>go(wide?'overview':'network')}>{wide?<Minimize2/>:<Expand/>}</Icon>
      </>}
    </div>
    <div className={'draw'+(w<630?' mini':'')+(compact?' compact':'')} ref={ref} style={{height:h}}>
      {w>0&&<>
        <svg className="links" width={w} height={h} aria-hidden="true">
          <defs>
            {['wire','hot','ghost'].map(id=><marker key={id} id={id} markerWidth="9" markerHeight="10" refX="7" refY="5" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M2 1.5 7 5 2 8.5" fill="none" stroke={'var(--'+id+')'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></marker>)}
          </defs>
          {groups.map(e=>{
            const kind=e.hot?'hot':e.planned?'ghost':'wire'
            return <g key={e.key} className={'route'+(e.dim?' dim':'')+(e.hot?' hot':'')}>
              <path d={e.path} className={e.planned?'future':'wire'} pathLength={e.planned?undefined:100} fill="none" stroke={'var(--'+kind+')'} strokeDasharray={e.planned?'4 5':undefined} markerEnd={'url(#'+kind+')'} markerStart={e.reverse?'url(#'+kind+')':undefined}/>
              {e.transfer&&<g className="transmit" fill="none" key={signal!.id+Number(clip?.finished)} strokeLinecap="round">
                <path className="trace" d={e.path} pathLength="100" stroke="var(--hot)" strokeWidth="4" strokeDasharray="20 110"/>
                <path className="tracer" d={e.path} pathLength="100" stroke="var(--hot)" strokeWidth="9" strokeDasharray=".1 110"/>
                <path className="tracer" d={e.path} pathLength="100" stroke="var(--bg)" strokeWidth="3" strokeDasharray=".1 110"/>
              </g>}
              {!e.planned&&<path d={e.path} stroke="transparent" strokeWidth={19} fill="none" cursor="pointer" onMouseEnter={()=>setHoverEdge(e.key)} onMouseLeave={()=>setHoverEdge('')} onClick={()=>openPair(e.sel?[]:[e.a,e.b])}/>}
            </g>
          })}
          {leader>=0&&people.map((m,i)=>i!==leader&&sources.includes(m.id)&&
            <path key={m.id} className="summary-route" d={routes(i,leader,0).path} fill="none" markerEnd="url(#hot)"/>)}
        </svg>
        {groups.map(e=>!e.planned&&e.label&&<button key={e.key} aria-label={name(p,e.a)+' 与 '+name(p,e.b)+' 的 '+e.items.length+' 条消息'} aria-pressed={e.sel} title={name(p,e.a)+' 与 '+name(p,e.b)+' · '+e.items.length+' 条消息'}
          className={'edge-label'+(e.hot?' hot':'')+(e.dim?' dim':'')+(e.transfer?(e.vertical?' transfer vertical':' transfer'):'')}
          style={{left:e.label.x,top:e.label.y}}
          onMouseEnter={()=>setHoverEdge(e.key)} onMouseLeave={()=>setHoverEdge('')}
          onFocus={ev=>{if(ev.currentTarget.matches(':focus-visible'))setKeyboard(e.key)}} onBlur={()=>setKeyboard('')}
          onClick={()=>openPair(e.sel?[]:[e.a,e.b])}>
          <MessageSquare size={12}/><span key={e.items.length}>{e.items.length}</span>
        </button>)}
        {people.map((m,i)=>{
          const point=points[i],running=p.tasks.find(t=>t.status==='working'&&current(t)===m.id)
          const on=!!(focus&&(focus.a===m.id||focus.b===m.id))||hover===m.id
          const phase=chat?.phases[m.id]
          const replying=!!phase&&phase!=='queued'
          const response=phase?phaseName(phase,summarizing):summarizing?sources.includes(m.id)?'参与汇总':'':
            question?.answered?.includes(m.id)?'已回复':question?.failures?.some(f=>f.id===m.id)?'未回复':question?.recipients?.includes(m.id)?'已停止':''
          const dim=!response&&!on&&(!!focus||task&&!task.steps.some(s=>s.agent===m.id))
          const sending=signal?.from===m.id,receiving=signal?.to===m.id
          return <button className={'person-node'+(on?' on':'')+(dim?' dim':'')+(running||replying?' running':'')} style={{top:point.y,left:point.x,width,height}}
            key={m.id} onMouseEnter={()=>setHover(m.id)} onMouseLeave={()=>setHover('')}
            title={m.name+' · '+m.role+'，查看成员'} onClick={()=>show({type:'member',id:m.id})}>
            <Avatar person={m} size={w<630?28:wide?40:34}/>
            <span className="node-text"><strong>{m.name}</strong><small>{response||(running?'运行中':m.role)}</small></span>
            {(running||replying)&&<span className="equalizer" aria-hidden="true"><i/><i/><i/></span>}
            {(sending||receiving)&&<i key={signal!.id+Number(clip?.finished)} aria-hidden="true" className={'node-signal '+(sending?'transmitter':'receiver')}/>}
          </button>
        })}
      </>}
    </div>
    {clip?<Caption player={player}/>:<div className="map-foot line">
      {chat?<button className="map-activity line" onClick={openRound}>
        <i className="live-dot"/><b>{summarizing?'主管汇总':chat.mode==='retry'?'补发中':'本轮回复'}</b>
        <span>{summarizing?sources.length+' 份公开回复':Object.keys(chat.phases).length+' 人待回复'}</span>
        <div className="grow"/>查看进度<ChevronRight size={13}/>
      </button>:recent||signal?<button className="hover-message line" onClick={()=>show({type:'message',id:(recent||signal)!.id})}><b>{name(p,(recent||signal)!.from)} → {name(p,(recent||signal)!.to)}</b><span>{(recent||signal)!.text}</span></button>
        :working&&job?<button className="map-activity line" onClick={()=>select(working.id)}>
          <i className="live-dot"/><b>{name(p,current(working))}</b><span>{job.phase?phaseText[job.phase]:'准备中'} · 第 {working.index+1}/{working.steps.length} 步</span>
          <div className="grow"/>{next&&<span>下一位 · {name(p,next.agent)}</span>}<ChevronRight size={13}/>
        </button>
        :groups.length>0?<>{history.length>0&&<span className="legend"><i/><span>{history.length} 条成员消息</span></span>}{groups.some(g=>g.planned)&&<span className="legend planned"><i/>计划交接</span>}<div className="grow"/>{!!history.length&&<span>点击连线查看对话</span>}</>:<span>安排多步任务后，这里会显示交接路线</span>}
    </div>}
  </section>
}
export function Handoffs(){
  const {p,select,link,pair}=useApp()
  const list=connections(p).filter(e=>e.items.length>0).sort((a,b)=>b.items.at(-1)!.at-a.items.at(-1)!.at)
  return <section className="handoffs"><h3>成员之间的沟通</h3>
    {list.map(e=><button key={e.a+e.b} className="line handoff" onClick={()=>link([e.a,e.b])}><Avatar person={member(p,e.a)} size={24}/>{name(p,e.a)}<ArrowRightLeft size={14}/><Avatar person={member(p,e.b)} size={24}/>{name(p,e.b)}<div className="grow"/><span>{e.items.length} 条消息</span><ChevronRight size={14}/></button>)}
    {!list.length&&<Empty title="暂时还没有交接消息"/>}
  </section>
}

