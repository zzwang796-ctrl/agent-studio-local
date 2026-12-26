import './typefaces'
import {CodexModels} from './codex-model'
import {transition} from './motion'
import React,{useState,useEffect,useLayoutEffect,useRef,useCallback,useMemo} from 'react'
import {createPortal} from 'react-dom'
import {createRoot} from 'react-dom/client'
import {Archive,ArchiveRestore,Activity as Pulse, ArrowLeft, ArrowRight, Bell, ChevronDown, ChevronRight, Circle, CircleCheck, CircleHelp, CirclePlus, Command, Ellipsis, FlaskConical, Folders, FolderPlus, KeyRound, LayoutDashboard, ListChecks, Menu, MessagesSquare, Monitor, Moon, Network, PanelLeft, PanelRight, Pencil, Plus, Search, Settings, Settings2, Sparkles, SquareTerminal, SquarePen, Sun, Users, X, Zap, type LucideIcon} from 'lucide-react'
import {progress,Context,Mark,Avatar,member,current,Icon,Meter,active,name,addressed,time,request,messageOf,Empty,BusyButton,useApp, type State,type AppState,type View,type Action,type DialogState,type Project} from './core'
import {AgentsNav,Home,sortProjects} from './agents'
import {CommandBar} from './company'
import {NetworkMap,Handoffs} from './network'
import {TaskList,Activity} from './tasks'
import {ChatPanel,Discussions} from './chat'
import {Dialog} from './forms'
import {NoticeButton,DeliveryNotice,useDeliveries} from './notifications'
import './style.css'
import './content.css'
import './dialogs.css'
import './chapters.css'
import './delivery.css'
import './network.css'
import './agents.css'
import './round.css'
import './motion.css'

const pages:Record<View,[string,LucideIcon]>={home:['任务首页',SquarePen],overview:['协作总览',LayoutDashboard],tasks:['全部任务',CircleCheck],chat:['团队对话',MessagesSquare],activity:['活动记录',Pulse],network:['协作网络',Network]}
function cached(key:string,fallback=''){try{return localStorage.getItem('as:'+key)||fallback}catch{return fallback}}
function cache(key:string,value:string){try{localStorage.setItem('as:'+key,value)}catch{}}
function useQuery(q:string){
  const [val,set]=useState(()=>matchMedia(q).matches)
  useEffect(()=>{const m=matchMedia(q);const sync=()=>set(m.matches);m.addEventListener('change',sync);return()=>m.removeEventListener('change',sync)},[q])
  return val
}
function Side({toggle}:{toggle:()=>void}){
  const {p,data,view,choose,go,show,online,unread}=useApp()
  const [projects,setProjects]=useState(true),[legacy,setLegacy]=useState(false)
  const home=view==='home'
  const {act,report}=useApp()
  const [expanded,expand]=useState(false)
  const [menu,open]=useState<{id:string,x:number,y:number}>()
  const popup=useRef<HTMLDivElement>(null)
  const target=data.projects.find(x=>x.id===menu?.id)
  const recent=sortProjects(data.projects.filter(x=>!x.archived))
  const archived=data.projects.filter(x=>x.archived)
  useLayoutEffect(()=>{
    if(!menu)return
    const box=popup.current
    if(!box)return
    const position=()=>{
      box.style.left=Math.max(6,Math.min(menu.x,innerWidth-box.offsetWidth-8))+'px'
      box.style.top=Math.max(6,Math.min(menu.y,innerHeight-box.offsetHeight-8))+'px'
    }
    position()
    box.querySelector('button')?.focus({preventScroll:true})
    const close=()=>open(undefined)
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault()
        const items=Array.from(box.querySelectorAll('button'))
        items[(items.indexOf(document.activeElement as HTMLButtonElement)+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()
      }
    }
    const outside=(e:Event)=>{if(!box.contains(e.target as Node))close()}
    window.addEventListener('keydown',key,true)
    window.addEventListener('pointerdown',outside,true)
    window.addEventListener('focusin',outside)
    window.addEventListener('resize',position)
    window.addEventListener('wheel',outside,true)
    return ()=>{
      window.removeEventListener('keydown',key,true)
      window.removeEventListener('pointerdown',outside,true)
      window.removeEventListener('focusin',outside)
      window.removeEventListener('resize',position)
      window.removeEventListener('wheel',outside,true)
    }
  },[menu])
  function row(project:Project){
    const more=(el:HTMLElement)=>{const r=el.getBoundingClientRect();open({id:project.id,x:r.right-18,y:r.bottom})}
    return <div className="project-line" key={project.id} onContextMenu={e=>{e.preventDefault();open({id:project.id,x:e.clientX,y:e.clientY})}}>
      <button className={'nav-row project-item '+(!home&&p.id===project.id?'here':'')} title={project.name}
        onKeyDown={e=>{if(e.key==='ContextMenu'||e.shiftKey&&e.key==='F10'){e.preventDefault();more(e.currentTarget)}}}
        onClick={e=>project.archived?more(e.currentTarget):transition('page',()=>choose(project.id))}>
        <Mark p={project}/><span>{project.name}</span>{project.demo&&<small className="demo-small">演练</small>}</button>
      <Icon title={'管理「'+project.name+'」'} className="project-more" onClick={e=>more(e.currentTarget)}><Ellipsis/></Icon>
    </div>
  }
  async function archive(x:Project){
    await act({type:'archiveProject',projectId:x.id,archived:!x.archived})
    open(undefined)
    if(!x.archived&&!home&&x.id===p.id)go('home')
    if(x.archived&&!x.company&&!x.tasks.length&&!x.messages.length)setLegacy(true)
    report(x.archived?'已恢复「'+x.name+'」':'已移到「已归档」，任务和消息已保留')
  }
  const hidden=recent.filter(x=>!x.tasks.length&&!x.messages.length&&!x.company&&x.id!==(!home?p.id:''))
  const list=active(p)
  const short=data.account?.windows.find(w=>w.minutes===300)
  return <aside className="sidebar">
    <div className="brand line"><button className="line home-link" title="返回任务首页" onClick={()=>go('home')}><img src="/icon.svg" alt=""/><b>Agent Studio</b></button><div className="grow"/><Icon title="收起侧栏" onClick={toggle}><PanelLeft/></Icon></div>
    <div className="side-scroll">
      <nav aria-label="工作台导航">
        <button className={'nav-row action-row '+(home?'active':'')} onClick={()=>go('home')}><LayoutDashboard/>任务首页<div className="grow"/>{!!data.proposals.length&&<small className="badge">{data.proposals.length}</small>}</button>
        {!home&&<><button className="nav-row action-row" onClick={()=>show({type:'assign',demo:p.demo})} aria-label="新建任务"><SquarePen/>新建任务<div className="grow"/><kbd>N</kbd></button>
        <button className="nav-row action-row" onClick={()=>show({type:'search'})} aria-label="快速查找"><Search/>搜索<div className="grow"/><kbd>Ctrl K</kbd></button></>}
        {!home&&(['overview','tasks','chat','activity'] as View[]).map(v=>{
          const [label,I]=pages[v]
          return <button key={v} aria-current={v===view||v==='overview'&&view==='network'?'page':undefined} className={'nav-row '+(v===view||v==='overview'&&view==='network'?'active':'')} onClick={()=>go(v)}>
            <I/>{label}<div className="grow"/>{v==='tasks'?<small>{list.length}</small>:v==='chat'&&unread>0?<small className="badge">{unread}</small>:null}
          </button>
        })}
      </nav>
      <div className="nav-section line"><button onClick={()=>setProjects(!projects)} aria-expanded={projects}>公司与项目<ChevronDown size={12}/></button><div className="grow"/><Icon title="新建公司任务" onClick={()=>show({type:'assign'})}><Plus/></Icon></div>
      {projects&&<>
        {recent.filter(x=>legacy||!hidden.includes(x)).map(row)}
        {!!hidden.length&&<button className="plain legacy" onClick={()=>setLegacy(!legacy)}>{legacy?'收起':'显示'}空项目 · {hidden.length}</button>}
        {!!archived.length&&<><button className="plain legacy" aria-expanded={expanded} onClick={()=>expand(!expanded)}><Archive size={13}/>已归档 · {archived.length}{expanded?<ChevronDown size={12}/>:<ChevronRight size={12}/>}</button>{expanded&&archived.map(row)}</>}
        {menu&&target&&createPortal(<div className="pop project-pop" ref={popup} aria-label="项目操作">
          <small>{target.name}</small>
          <button onClick={()=>{open(undefined);show({type:'rename',projectId:target.id})}}><Pencil/>重命名</button>
          <BusyButton run={()=>archive(target)}>{target.archived?<><ArchiveRestore/>恢复到项目列表</>:<><Archive/>归档项目</>}</BusyButton>
        </div>,document.body)}
      </>}
      {!home&&<button className="nav-row org-access" onClick={()=>show({type:'org'})}><Users/>当前团队<div className="grow"/><small>{p.members.length}</small></button>}
    </div>
    <AgentsNav/>
    <div className="side-bottom">
      {short&&<button className="quota-mini" onClick={()=>show({type:'settings'})} title="上次读取的五小时剩余额度，点击刷新">
        <span>Codex · 5 小时剩余</span><b>{short.remaining}%</b>
      </button>}
      <button className="nav-row" onClick={()=>show({type:'import'})}><SquareTerminal/>Codex 会话</button>
      <button className="nav-row" onClick={()=>show({type:'settings'})}><Settings/>模型与设置</button>
      <div className="service line"><i className={online?'live-dot':'dead-dot'}/>{online?'本地服务已连接':'正在重新连接'}<div className="grow"/><small>v0.5.5</small></div>
    </div>
  </aside>
}
function ProjectBar(){
  const {p,data,show,choose}=useApp()
  const [open,set]=useState(false)
  const tasks=active(p)
  const {value,max,accepted}=progress(p)
  const pct=max?Math.round(100*value/max):0
  return <div className="project-bar line">
    <div className="popup-anchor">
      <button className="project-title line" aria-expanded={open} onClick={()=>set(!open)} title={p.name}><Mark p={p}/><h1>{p.name}</h1><ChevronDown size={17}/></button>
      {open&&<><button className="dismiss" aria-label="关闭项目菜单" onClick={()=>set(false)}/><div className="pop start">
        {data.projects.filter(x=>!x.archived).map(x=><button key={x.id} onClick={()=>{set(false);transition('page',()=>choose(x.id))}}><Mark p={x}/><span>{x.name}</span>{p.id===x.id&&<CircleCheck size={14}/>}</button>)}
        <hr/><button onClick={()=>{set(false);show({type:'rename'})}}><Pencil/>重命名项目</button>
        <button onClick={()=>{set(false);show({type:'org'})}}><Users/>查看当前团队</button>
        <button onClick={()=>{set(false);show({type:'assign'})}}><Plus/>新建公司任务</button>
      </div></>}
    </div>
    <div className="grow"/>
    {tasks.length?<div className="project-progress line" title={(p.company?'执行 '+value+' / '+max+' 步 · ':'')+accepted+' 项验收通过，共 '+tasks.length+' 项'}>
      <span>{accepted} / {tasks.length} {p.company?'已验收':'已完成'}</span><Meter label={p.company?'执行进度':'验收进度'} max={max} value={value}/><b>{p.company?'执行 ':''}{pct}%</b>
    </div>:<button className="plain first-task" onClick={()=>show({type:'new'})}><Plus size={15}/>创建首个任务</button>}
  </div>
}
function RecentMessage(){
  const {p,select,link,task,pair}=useApp()
  const msg=p.messages.findLast(m=>m.from!=='system'&&(!task||m.taskId===task.id)&&(!pair||pair.includes(m.from)&&pair.includes(m.to))&&!p.tasks.find(t=>t.id===m.taskId)?.archived)
  if(!msg)return null
  return <button className="recent-message" onClick={()=>pair?link(pair):select(msg.taskId||undefined)} aria-label="查看最新消息">
    <Avatar person={member(p,msg.from)} me={msg.from==='me'} size={31}/>
    <span className="recent-copy">
      <span className="line"><b>{name(p,msg.from)}</b><ArrowRight size={12}/><span>{addressed(p,msg)}</span><div className="grow"/><small>{time(msg.at)}</small></span>
      <span className="recent-text">{msg.text}</span>
    </span><ChevronRight size={16}/>
  </button>
}
function Main(){
  const {p,view,show}=useApp()
  if(view==='home')return <Home/>
  return <main className={'work '+view}>
    {view==='chat'?<Discussions/>:<>
      <ProjectBar/>
      {p.company&&<CommandBar/>}
      {view==='overview'||view==='network'?<>
        {(!p.company||p.members.length>1)&&<NetworkMap wide={view==='network'}/>}
        <RecentMessage/>
        {view==='network'?<Handoffs/>:<TaskList/>}
      </>:view==='tasks'?<TaskList full/>:<Activity/>}
    </>}
  </main>
}

function App(){
  const [data,setData]=useState<State>(),[online,setOnline]=useState(false),[closed,setClosed]=useState(false)
  const [pid,setPid]=useState(cached('project','demo')),[view,setView]=useState<View>(cached('landing-03')==='project'?'overview':'home')
  const [taskId,setTask]=useState<string>(),[pair,setPair]=useState<string[]>()
  const [dialog,setDialog]=useState<DialogState|null>(null)
  const show=(d:DialogState|null)=>{report('');setDialog(d);if(d)setLeft(false)}
  const [dark,setDark]=useState(cached('mode','dark')==='dark')
  const [compact,setCompact]=useState(cached('compact')==='1')
  const [left,setLeft]=useState(false),[right,setRight]=useState(false),[hideChat,setHideChat]=useState(false)
  const [toast,report]=useState(''),[fatal,setFatal]=useState('')
  const narrow=useQuery('(max-width: 980px)'),menuMode=useQuery('(max-width: 1199px)')
  const project=data?.projects.find(x=>x.id===pid)||data?.projects[0]
  const {unread:unseenIds,markRead,next,dismiss}=useDeliveries(data)
  const [focus,highlightMessage]=useState<{id:string,replay:boolean}>()
  const [reduced,setReduced]=useState(cached('reduce')==='1')
  const [confirmRuns,setConfirmRuns]=useState(cached('confirm-runs')==='1')
  const toggleRunConfirmation=()=>{setConfirmRuns(!confirmRuns);cache('confirm-runs',confirmRuns?'0':'1')}
  const toggleMotion=()=>{setReduced(!reduced);cache('reduce',reduced?'0':'1')}
  useLayoutEffect(()=>{document.documentElement.toggleAttribute('data-reduce',reduced)},[reduced])
  const [focusChapter,centerChapter]=useState('')
  const [lastSeen,setLast]=useState<Record<string,number>>({})
  const accept=useCallback((s:State)=>setData(x=>x&&x.revision>=s.revision?x:s),[])
  const pending=useRef(false)
  pending.current=!!(data?.requests.length||data?.jobs.length||data?.chats?.length)
  const seen=useCallback(()=>{
    if(project) setLast(l=>l[project.id]===project.messages.length?l:{...l,[project.id]:project.messages.length})
  },[project])
  useEffect(()=>{
    if(closed)return
    let active=true
    let last=0
    async function sync(){
      try{const s=await request(); if(active){accept(s);last=s.revision;setFatal('');setOnline(true)}}
      catch(e){if(active){setOnline(false);setFatal(messageOf(e))}}
    }
    const events=new EventSource('/events')
    events.onmessage=e=>{if(Number(e.data)!==last)void sync();else setOnline(true)}
    events.onerror=()=>{if(active)setOnline(false)}
    const refresh=()=>{if(document.visibilityState==='visible')void sync()}
    document.addEventListener('visibilitychange',refresh)
    const timeout=setTimeout(()=>{if(!last)void sync()},1200)
    // A missed completion event must never leave the UI waiting forever.
    // Reads /state only. Never re-submit a message or re-run a model.
    const check=setInterval(()=>{if(pending.current&&document.visibilityState==='visible')void sync()},7000)
    return()=>{active=false;events.close();clearTimeout(timeout);clearInterval(check);document.removeEventListener('visibilitychange',refresh)}
  },[closed])
  useEffect(()=>{if(!toast)return;const id=setTimeout(()=>report(''),3000);return()=>clearTimeout(id)},[toast])
  useLayoutEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light';cache('mode',dark?'dark':'light')},[dark])
  useEffect(()=>{
    const keys=(e:KeyboardEvent)=>{
      if(dialog)return
      if(e.key==='Escape'){setLeft(false);setRight(false);setPair(undefined);setTask(undefined);return}
      if(view!=='home'&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();show({type:'search'})}
      if(!e.altKey&&!e.metaKey&&!e.ctrlKey&&e.key.toLowerCase()==='n'&&!['INPUT','SELECT','TEXTAREA'].includes((e.target as HTMLElement)?.tagName)){
        e.preventDefault()
        if(view==='home')document.querySelector<HTMLTextAreaElement>('.on-desk textarea')?.focus()
        else show({type:'assign',demo:!!project?.demo})
      }
    }
    window.addEventListener('keydown',keys)
    return()=>window.removeEventListener('keydown',keys)
  },[dialog,view,project?.demo])
  const act:Action=async b=>{
    const r=await request({projectId:project?.id,...b})
    if(r.state)accept(r.state)
    if(r.closed){setClosed(true);setOnline(false)}
    return r
  }
  if(closed)return <div className="splash"><img src="/icon.svg"/><h2>工作台已关闭</h2><p>需要继续时，双击启动脚本，再刷新此页面。</p></div>
  if(!data||!project)return <div className="splash"><img src="/icon.svg" alt=""/><h2>Agent Studio</h2>{fatal?<><p>{fatal}</p><button className="primary" onClick={()=>location.reload()}>重新连接</button></>:<i className="spinner"/>}</div>
  const p=project,my=data.projects.find(x=>!x.archived&&!x.demo&&x.company)?.id||''
  const choose=(id:string)=>{
    setPid(id);cache('project',id);cache('landing-03','project');setView('overview');setTask(undefined);setPair(undefined);setLeft(false);setRight(false)
  }
  const select=(id?:string)=>transition('pane',()=>{
    if(view==='home'){setView('overview');cache('landing-03','project')}
    setTask(id);setPair(undefined);setLeft(false);setRight(true);setHideChat(false)
  })
  const link=(ids:string[])=>transition('pane',()=>{
    setTask(undefined);setPair(ids.length?ids:undefined)
    if(ids.length){setRight(true);setHideChat(false)}
  })
  const go=(v:View)=>transition('page',()=>{
    cache('landing-03',v==='home'?'home':'project')
    if(v==='home'||v===view||v==='chat'&&left){setPair(undefined);setTask(undefined)}
    setView(v);setLeft(false);setRight(false);if(v==='chat')setHideChat(false)
  })
  const toggle=()=>transition('pane',()=>{if(menuMode)setLeft(!left);else {setCompact(!compact);cache('compact',!compact?'1':'0')}})
  const task=p.tasks.find(t=>t.id===taskId)
  const unseen=Math.max(0,p.messages.length-(lastSeen[p.id]??p.messages.length))
  const toggleDark=()=>transition('theme',()=>setDark(!dark))
  const hide=hideChat&&view!=='chat'&&!narrow
  const chat=data.chats?.find(j=>j.pid===p.id)
  const pop=narrow&&right
  const isChat=view==='chat',home=view==='home'
  const fold=menuMode?!left:compact
  const newItems=unseenIds.filter(id=>p.messages.some(m=>m.id===id))
  const ctx:AppState={data,p,view,task,pair,online,my,focusMessage:focus?.id,replaying:!!focus?.replay,highlightMessage,reduced,toggleMotion,confirmRuns,toggleRunConfirmation,overlay:!!dialog||left||pop,show,act,report,go,select,choose,link,dark,toggleDark,unread:unseen,seen,toast,newItems,markRead,focusChapter,centerChapter}
  return <Context.Provider value={ctx}>
    <div className={'app '+(fold?'fold ':'')+(hide?'hide-chat ':'')+(pop?'show-chat ':'')+(isChat?'chat-view':'')}>
      {menuMode&&left&&<button className="shade" aria-label="隐藏侧栏" onClick={toggle}/>}
      {!fold&&<Side toggle={toggle}/>}
      <div className="body">
        <header className="topbar line">
          {fold&&<Icon title="展开侧栏" onClick={toggle}>{menuMode?<Menu/>:<PanelLeft/>}</Icon>}
          <div className="crumb line"><span>工作台</span><ChevronRight size={13}/><b>{pages[view][0]}</b></div>
          <div className="grow"/>
          {!home&&p.demo&&<button className="demo-switch" title="演示数据仅在本机运行，点击进入我的真实项目" onClick={()=>my?transition('page',()=>choose(my)):show({type:'assign',demo:false})}><FlaskConical size={14}/><span>演示模式</span><span className="demo-go">{my?'进入真实项目':'新建真实任务'}<ArrowRight size={13}/></span></button>}
          {fold&&!home&&<button className="quick" onClick={()=>show({type:'search'})} title="快速查找" aria-label="快速查找"><Search size={16}/><span>搜索</span><kbd>Ctrl K</kbd></button>}
          {!home&&<NoticeButton/>}
          <Icon title={dark?'切换浅色':'切换深色'} onClick={toggleDark}>{dark?<Sun/>:<Moon/>}</Icon>
          {hide&&<button className="plain restore-team" onClick={()=>transition('pane',()=>setHideChat(false))}>{chat?<><Avatar person={member(p,Object.keys(chat.phases)[0])} size={18}/>{chat.mode==='summary'?'汇总中':Object.keys(chat.phases).length+' 人待回复'} · </>:<MessagesSquare size={15}/>}展开聊天</button>}
          {!isChat&&!home&&!hide&&<Icon title={narrow?'打开消息':'隐藏消息'} onClick={()=>transition('pane',()=>{if(narrow)setRight(!right);else setHideChat(!hideChat)})}>{narrow?chat?<Avatar person={member(p,Object.keys(chat.phases)[0])} size={21}/>:<MessagesSquare/>:<PanelRight/>}</Icon>}
          {fold&&!home&&<><span className="divider"/>
          <button className="primary create" title="新建任务 (N)" onClick={()=>show({type:'assign',demo:p.demo})}><Plus size={17}/>新建任务</button></>}
        </header>
        {(!online||fatal)&&<div className="offline line">{fatal||'本地服务连接中断，正在重连'}<button onClick={()=>location.reload()}>刷新</button></div>}
        <div className="columns">
          <Main key={p.id+(view==='network'?'overview':view)}/>
          {pop&&<button className="shade side-shade" onClick={()=>transition('pane',()=>setRight(false))} aria-label="收起消息"/>}
          {!home&&!hide&&(!narrow||pop)&&<div className="right-wrap">
            {pop&&<button className="mobile-return" onClick={()=>transition('pane',()=>setRight(false))}><ArrowLeft size={15}/>返回{pages[view][0]}</button>}
            <ChatPanel key={p.id} collapse={()=>transition('pane',()=>{if(isChat)setView('overview');setRight(false);setHideChat(true)})}/>
          </div>}
        </div>
      </div>
    </div>
    {dialog&&<Dialog key={dialog.type+(dialog.type==='preview'?'':dialog.id||'')+p.id} d={dialog}/>}
    {next&&!dialog&&<DeliveryNotice key={next} id={next} dismiss={dismiss}/>}
    {toast&&!dialog&&<div className="toast line" role="status">{toast}<Icon title="关闭提示" onClick={()=>report('')}><X/></Icon></div>}
  </Context.Provider>
}
createRoot(document.getElementById('root')!).render(<CodexModels><App/></CodexModels>)

