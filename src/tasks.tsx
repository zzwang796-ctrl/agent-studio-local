import {useMemo,useState} from 'react'
import {StickyNote} from 'lucide-react'
import {Segments,transition} from './motion'
import {StickyBoard} from './chapters'
import {DeliveryLink} from './delivery'
import {Archive, ArrowRight, ArrowUpRight, Check, ChevronDown, Columns3, Filter, List, ListFilter, Plus, RotateCcw, Search, UserRound, X} from 'lucide-react'
import {useApp,member,current,labels,priority,Avatar,StatusIcon,Icon,Meter,active,total,done,Empty,Clear,Select,date,time,name,addressed,relative,useTime,BusyButton,type Task,type Status,type Msg} from './core'

export function StepMeter({t}:{t:Task}){
  return <span className={'step-meter '+t.status} title={'已完成 '+done(t)+' / '+total(t)+' 项'+(t.discussion||t.depends?'':'，含最终验收')}><Meter value={done(t)} max={total(t)}/><span>{Math.round(100*done(t)/total(t))}%</span></span>
}
function Priority({t}:{t:Task}){
  return <span className={'priority '+t.priority} title={'优先级 · '+priority[t.priority]} aria-label={'优先级 · '+priority[t.priority]}><i/><i/><i/></span>
}
export function TaskList({full=false}:{full?:boolean}){
  const {p,task,select,show,go}=useApp()
  const [layout,setLayout]=useState<'notes'|'rows'|'cards'>('notes')
  const [filters,setFilters]=useState(false)
  const [q,setQ]=useState('')
  const [who,setWho]=useState('all')
  const [what,setWhat]=useState('all')
  const [archive,setArchive]=useState(false)
  const [sort,setSort]=useState('latest')
  const [expand,setExpand]=useState(false)
  const now=useTime()
  const filtering=q||who!=='all'||what!=='all'||archive
  const all=p.tasks.filter(t=>!t.discussion&&t.archived===archive)
  const found=all.filter(t=>(who==='all'||current(t)===who)&&(what==='all'||what===t.status)&&(t.code+' '+t.title+' '+t.brief).toLowerCase().includes(q.toLowerCase()))
  const weights={high:2,normal:1,low:0}
  if(sort==='priority')found.sort((a,b)=>weights[b.priority]-weights[a.priority])
  if(sort==='updated')found.sort((a,b)=>b.updated-a.updated)
  const groups:{title:string,states:Status[]}[]=[{title:'待开始',states:['todo']},{title:'执行中',states:['working','paused','waiting','error']},{title:'待验收',states:['review']},{title:'已完成',states:['done']}]
  const limit=!full&&!expand&&found.length>8&&layout==='rows'?8:found.length
  const clear=()=>{setQ('');setWho('all');setWhat('all');setArchive(false)}
  const rows=found.slice(0,limit)
  return <section className={'tasks '+(full?'full-tasks':'')}>
    <div className="line task-top">
      <h2>{layout==='notes'?'章节便签':full?'全部任务':'任务进度'}</h2><span className="count">{layout==='notes'?p.chapters.length:found.length}</span>
      <div className="grow"/>
      {layout==='notes'&&!archive&&<button className="plain new-chapter" title="新建章节" aria-label="新建章节" onClick={()=>show({type:'chapter'})}><Plus size={15}/><span>新章节</span></button>}
      <button className={'filter-button '+(filtering||filters?'selected-text':'')} onClick={()=>setFilters(!filters)} aria-expanded={filters} aria-label="筛选"><ListFilter size={16}/><span>筛选</span>{filtering?<i/>:null}</button>
      <Segments label="任务视图" value={layout}>
        <Icon title="便签视图" aria-pressed={layout==='notes'} onClick={()=>transition('layout',()=>setLayout('notes'))}><StickyNote/></Icon>
        <Icon title="列表视图" aria-pressed={layout==='rows'} onClick={()=>transition('layout',()=>setLayout('rows'))}><List/></Icon>
        <Icon title="看板视图" aria-pressed={layout==='cards'} onClick={()=>transition('layout',()=>setLayout('cards'))}><Columns3/></Icon>
      </Segments>
      {full&&layout!=='notes'&&<Icon title="添加任务" onClick={()=>show({type:'new'})}><Plus/></Icon>}
    </div>
    {filters&&<div className="filters line">
      <label className="query"><Search size={15}/><input aria-label="搜索项目任务" placeholder="搜索任务" value={q} onChange={e=>setQ(e.target.value)}/></label>
      <Select aria-label="状态筛选" value={what} onChange={e=>setWhat(e.target.value)}>
        <option value="all">所有状态</option>{Object.entries(labels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
      </Select>
      <Select aria-label="负责人筛选" value={who} onChange={e=>setWho(e.target.value)}><option value="all">所有成员</option>{p.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</Select>
      <Select aria-label="排序方式" value={sort} onChange={e=>setSort(e.target.value)}><option value="latest">创建时间</option><option value="updated">最近更新</option><option value="priority">优先级</option></Select>
      <Icon className={archive?'selected-text':''} title={archive?'查看未归档任务':'查看归档任务'} onClick={()=>setArchive(!archive)}><Archive/></Icon>
      {!!filtering&&<Clear onClick={clear}/>}
    </div>}
    {!filters&&!!filtering&&<button className="subtle line" onClick={clear}>{archive?'正在查看归档':'已筛选'} · 清除 <X size={12}/></button>}
    {layout==='notes'?<StickyBoard rows={found} filtering={!!filtering} sorted={sort!=='latest'} clear={clear}/>:!rows.length?<Empty title={filtering?'没有符合条件的任务':'给团队安排第一项任务'} desc={filtering?'尝试调整筛选条件':p.members.every(m=>m.provider==='codex')?'可让策划先拆解任务。所有成员使用同一个 Codex 订阅，执行前由你确认。':'可分别选择成员的模型。先配置需要的连接，再分配执行顺序。'}>
      <button className="secondary" onClick={filtering?clear:()=>show({type:'new'})}>{filtering?'清除筛选':'新建任务'}</button>
    </Empty>:layout==='rows'?<div className="rows">
      <div className="row th"><span>任务</span><span>负责人</span><span>状态</span><span>进度</span><span className="updated">更新时间</span></div>
      {rows.map(t=><button key={t.id} className={'row tr '+(task?.id===t.id?'selected':'')} onClick={()=>select(t.id)} title={t.code+' · '+t.title}>
        <span className="topic"><Priority t={t}/><small className="code">{t.code}</small><strong>{t.title}</strong></span>
        <span className="owner"><Avatar person={member(p,current(t))} size={23}/><span>{name(p,current(t))}</span></span>
        <StatusIcon t={t}/><StepMeter t={t}/><span className="updated">{relative(t.updated,now)}</span>
      </button>)}
      {limit<found.length&&<button className="line more" onClick={()=>setExpand(true)}>展开其余 {found.length-limit} 项任务 <ChevronDown size={14}/></button>}
    </div>:<div className="kanban">
      {groups.map(g=>{
        const items=rows.filter(t=>g.states.includes(t.status))
        return <div key={g.title} className="lane">
          <div className="line lanehead">{g.title}<span className="count">{items.length}</span></div>
          {items.map(t=><button className={'tile '+(task?.id===t.id?'selected':'')} key={t.id} onClick={()=>select(t.id)}>
            <div className="line"><Priority t={t}/><small>{t.code}</small><div className="grow"/><Avatar person={member(p,current(t))} size={23}/></div>
            <strong>{t.title}</strong>
            <StepMeter t={t}/>
            <div className="line"><StatusIcon t={t}/><div className="grow"/><span className="muted">{done(t)}/{total(t)}</span></div>
          </button>)}
          {!items.length&&<div className="no-cards">暂无任务</div>}
        </div>
      })}
    </div>}
  </section>
}
export function Activity(){
  const {p,select,show}=useApp()
  const [q,setQ]=useState('')
  const [who,setWho]=useState('all')
  const [limit,setLimit]=useState(60)
  const rows=useMemo(()=>[...p.messages].reverse().filter(x=>(who==='all'||who===x.from||who===x.to||x.recipients?.includes(who)||x.recipient===who)&&(x.text+' '+(p.tasks.find(t=>t.id===x.taskId)?.title||'')).toLowerCase().includes(q.toLowerCase())),[p,who,q])
  const usage=rows.reduce((n,x)=>n+(x.usage?.input||0)+(x.usage?.output||0),0)
  return <section className="activity">
    <div className="line task-top"><h2>活动记录</h2><span className="count">{rows.length}</span><div className="grow"/>{usage>0&&<small>已报告 {usage.toLocaleString()} tokens</small>}</div>
    <div className="line filters">
      <label className="query"><Search size={16}/><input placeholder="搜索记录和任务" value={q} onChange={e=>setQ(e.target.value)}/></label>
      <Select value={who} aria-label="活动成员" onChange={e=>setWho(e.target.value)}><option value="all">所有成员</option>{p.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</Select>
    </div>
    {rows.slice(0,limit).map(x=>{
      const t=p.tasks.find(t=>t.id===x.taskId)
      return <div className="event" key={x.id}>
        <Avatar person={member(p,x.from)} me={x.from==='me'}/>
        <div><div className="line event-user"><b>{name(p,x.from)}</b><ArrowRight size={13}/>{addressed(p,x)}<span className="grow"/><small>{date(x.at)}</small></div>
          <button className="excerpt" onClick={()=>show({type:'message',id:x.id})}>{x.text}</button>
          <DeliveryLink m={x}/>
          <div className="line event-tags">{t&&<button className="ticket" onClick={()=>select(t.id)}>{t.code} · {t.title}</button>}
          {x.duration!==undefined&&<small>{x.example?'本地演练':x.model} · {(x.duration/1000).toFixed(1)}s</small>}
          {x.usage&&<small>输入 {x.usage.input??'—'} / 输出 {x.usage.output??'—'}</small>}</div></div>
      </div>
    })}
    {!rows.length&&<Empty title="没有找到活动记录"/>}
    {limit<rows.length&&<button className="secondary" onClick={()=>setLimit(limit+60)}>加载更多</button>}
  </section>
}

