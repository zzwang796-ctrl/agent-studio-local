import React,{useState,useEffect,useLayoutEffect,useRef,useCallback} from 'react'
import {Bookmark,CheckCheck,ChevronLeft,ChevronRight,Ellipsis,Eye,FileText,GripVertical,Plus} from 'lucide-react'
import {allowMotion} from './motion'
import {useApp,blockers,current,member,Avatar,name,latest,active,messageOf,done,total,Icon,labels,icons,Meter,type Chapter,type Task,type Project} from './core'

// Measure the previous grid positions before paint. The motion follows the actual reorder.
function usePaperMotion(rail:React.RefObject<HTMLDivElement|null>,key:string){
  const old=useRef(new Map<string,{x:number,y:number,cid:string}>())
  const lastWidth=useRef(0)
  useLayoutEffect(()=>{
    const board=rail.current
    if(!board)return
    const reduce=!allowMotion()
    const box=board.getBoundingClientRect(),now=new Map<string,{x:number,y:number,cid:string}>()
    const pending:{el:HTMLElement,x:number,y:number}[]=[]
    for(const el of board.querySelectorAll<HTMLElement>('[data-card],[data-task]')){
      const card=el.closest<HTMLElement>('[data-card]')!
      const id=el.dataset.card||el.dataset.task!
      const r=el.getBoundingClientRect()
      const x=r.left-box.left+board.scrollLeft,y=r.top-box.top
      const cid=card.dataset.card!,prev=old.current.get(id)
      now.set(id,{x,y,cid})
      if(!prev||reduce||board.clientWidth!==lastWidth.current)continue
      if(!el.dataset.card&&prev.cid!==cid){
        el.animate([{background:'var(--tint)',opacity:.55,translate:'0 5px'},{background:'var(--tint)',opacity:1,translate:'0 0',offset:.46},{background:'transparent'}],{duration:520,easing:'ease-out'})
      }else{
        const dx=el.dataset.card?prev.x-x:0,dy=prev.y-y
        if(Math.abs(dx)>4||Math.abs(dy)>4)pending.push({el,x:dx,y:dy})
      }
    }
    for(const {el,x,y} of pending)el.animate([{translate:x+'px '+y+'px'},{translate:'0px 0px'}],{duration:380,easing:'cubic-bezier(.2,.72,.21,1)'})
    lastWidth.current=board.clientWidth
    old.current=now
  },[key])
}

export function chapterRows(p:Project,cid:string){
  return active(p).filter(t=>t.chapterId===cid).sort((a,b)=>(a.order||0)-(b.order||0))
}
function Thread({running}:{running:boolean}){
  return <span className={'paper-thread'+(running?' moving':'')} aria-hidden="true">
    <svg viewBox="0 0 28 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path className="thread-line" pathLength="1" d="M0 7H25"/>
      <path d="m20 2 5 5-5 5"/>
    </svg>
  </span>
}
function StickyRow({t}:{t:Task}){
  const {p,task,show,select,newItems,focusMessage}=useApp()
  const tracked=focusMessage&&p.messages.some(m=>m.id===focusMessage&&m.taskId===t.id)
  const IconState=icons[t.status]
  const result=latest(p,t)
  const changed=p.messages.findLast(m=>m.taskId===t.id&&m.revision)
  const fresh=p.messages.filter(m=>m.taskId===t.id&&m.kind!=='error'&&newItems.includes(m.id))
  const target=changed||result
  const rev=target?.revision
  const freshFile=fresh.findLast(m=>m.revision)
  const file=freshFile?.revision?.files[0]
  const note=fresh.findLast(m=>!m.revision)
  const who=current(t)
  const waiting=blockers(p,t)
  const status=waiting.length?'等待上游':t.steps[t.index]?.review&&t.status==='paused'?'待主管审核':labels[t.status]
  const pct=Math.round(done(t)*100/total(t))
  const prev=useRef(t.status)
  const [justCompleted,setJustCompleted]=useState(false)
  useLayoutEffect(()=>{
    setJustCompleted(t.status==='done'&&prev.current!=='done')
    prev.current=t.status
  },[t.status])
  return <div className={'paper-row '+t.status+(task?.id===t.id?' chosen':'')+(fresh.length?' fresh':'')+(justCompleted?' completed-now':'')+(tracked?' tracked':'')} data-task={t.id}>
    <button onClick={()=>select(t.id)} className="paper-task" aria-pressed={task?.id===t.id} title={t.code+' · '+t.title+' · '+labels[t.status]+' '+pct+'%'}>
      <span className="paper-row-title"><IconState size={16} aria-label={labels[t.status]}/><strong>{t.title}</strong></span>
      <span className="paper-person">
        <Avatar person={member(p,who)} size={17}/>
        <span>{name(p,who)}</span>
        <i/>
        <span>{status}</span>
        {pct>0&&pct<100&&<span className="paper-pct">{pct}%</span>}
      </span>
      <Meter value={done(t)} max={total(t)} label={t.title+'进度'}/>
    </button>
    {target&&<button className="paper-preview" onClick={()=>show({type:'preview',id:target.id})} title={rev?'预览 '+rev.files.map(f=>f.path).join('、'):'查看 '+name(p,target.from)+' 的交付'} aria-label={'预览「'+t.title+'」'+(rev?'文件改动':'交付内容')}>
      {newItems.includes(target.id)&&<i className="ink-dot"/>}{rev?<Eye/>:<FileText/>}<span>{rev?'预览':target.kind==='question'?'提问':'交付'}</span>
    </button>}
    {freshFile&&file&&<button key={freshFile.id} className="ink-update" title={'定位文件改动 · '+file.path} onClick={()=>show({type:'preview',id:freshFile.id,mode:'diff'})}>
      <span>{name(p,freshFile.from)} · {file.path.split('/').at(-1)}</span><b>{file.start?'L'+file.start+' ':''}+{file.added} −{file.removed}</b>
    </button>}
    {note&&rev&&<button key={note.id} className="ink-update" onClick={()=>show({type:'preview',id:note.id})}><FileText size={12}/><span>{name(p,note.from)} · {note.kind==='question'?'等你确认':note.label||'新交付'}</span><ChevronRight size={12}/></button>}
    {!t.archived&&<Icon title={'移动「'+t.title+'」'} className="grip-row" onClick={()=>show({type:'move',id:t.id})}><GripVertical/></Icon>}
  </div>
}
export function StickyBoard({rows,filtering,sorted,clear}:{rows:Task[],filtering:boolean,sorted:boolean,clear:()=>void}){
  const {p,show,task,act,report,focusChapter,centerChapter}=useApp()
  const [edge,setEdge]=useState({left:false,right:false,index:0})
  const rail=useRef<HTMLDivElement>(null)
  const [drag,setDrag]=useState<{id:string,kind:'task'|'chapter'}>()
  const [over,setOver]=useState<{cid:string,tid?:string}>()
  const chapters=p.chapters.filter(c=>!filtering||rows.some(t=>t.chapterId===c.id))
  usePaperMotion(rail,chapters.map(c=>c.id).join('|')+rows.map(t=>[t.id,t.chapterId,t.order].join()).join('|'))
  const cards=()=>[...(rail.current?.querySelectorAll<HTMLElement>('[data-card]')||[])]
  const measure=useCallback(()=>{
    const el=rail.current
    if(!el)return
    const max=el.scrollWidth-el.clientWidth
    const idx=cards().findLastIndex(c=>c.offsetLeft-el.scrollLeft<=c.clientWidth*.4)
    setEdge(prev=>{
      const next={left:el.scrollLeft>3,right:el.scrollLeft<max-3,index:Math.max(0,idx)}
      return prev.left===next.left&&prev.right===next.right&&prev.index===next.index?prev:next
    })
  },[])
  useLayoutEffect(()=>{
    if(!rail.current)return
    const observer=new ResizeObserver(measure)
    observer.observe(rail.current)
    measure()
    return()=>observer.disconnect()
  },[chapters.length,measure,filtering])
  const scrollTo=(i:number)=>{
    const el=rail.current,c=cards()[Math.max(0,i)]
    if(!el||!c)return
    el.scrollTo({left:c.offsetLeft-5,behavior:allowMotion()?'smooth':'instant'})
  }
  useEffect(()=>{
    const cid=focusChapter||task?.chapterId
    if(!cid)return
    const i=cards().findIndex(c=>c.dataset.card===cid),c=cards()[i]
    const el=rail.current
    if(c&&el&&(c.offsetLeft<el.scrollLeft-2||c.offsetLeft+c.clientWidth>el.scrollLeft+el.clientWidth+2))scrollTo(i)
    if(focusChapter)centerChapter('')
  },[focusChapter,task?.id,task?.chapterId])
  function reset(){setDrag(undefined);setOver(undefined)}
  const onDrag=(e:React.DragEvent,c:Chapter)=>{
    if(!drag)return
    e.preventDefault()
    const node=(e.target as HTMLElement).closest<HTMLElement>('[data-task]')
    const tid=drag.kind==='task'?node?.dataset.task:undefined
    if(over?.cid!==c.id||over?.tid!==tid)setOver({cid:c.id,tid})
    const el=rail.current
    if(el){
      const box=el.getBoundingClientRect()
      if(e.clientX<box.left+36)el.scrollLeft-=16
      if(e.clientX>box.right-36)el.scrollLeft+=16
    }
  }
  const drop=(e:React.DragEvent,c:Chapter)=>{
    if(!drag)return
    e.preventDefault()
    reset()
    const pos=p.chapters.findIndex(x=>x.id===c.id)
    const src=p.chapters.find(x=>x.id===drag.id)
    const args=src?{type:'chapter',chapterId:src.id,title:src.title,color:src.color,position:pos}
      :{type:'moveTask',taskId:drag.id,chapterId:c.id,beforeId:over?.cid===c.id?over.tid:undefined}
    act(args).then(()=>{centerChapter(src?.id||c.id);report(src?'已调整章节顺序':'已调整子任务位置')}).catch(e=>report(messageOf(e)))
  }
  const start=(e:React.DragEvent,kind:'task'|'chapter',id:string)=>{
    e.stopPropagation()
    setDrag({id,kind})
    e.dataTransfer.effectAllowed='move'
    e.dataTransfer.setData('text/plain',id)
  }
  const add=()=>show({type:'chapter'})
  if(!chapters.length)return <div className="empty"><b>没有符合条件的子任务</b><button className="secondary" onClick={clear}>清除筛选</button></div>
  return <div className="papers">
    <div className={'paper-rail'+(drag?' dragging':'')} ref={rail} onScroll={measure} onDragEnd={reset} role="region" aria-label="章节便签" tabIndex={0}
      onKeyDown={e=>{if(e.target===e.currentTarget&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();scrollTo(edge.index+(e.key==='ArrowLeft'?-1:1))}}}>
      {chapters.map((c,i)=>{
        const items=rows.filter(t=>t.chapterId===c.id)
        if(!sorted)items.sort((a,b)=>(a.order||0)-(b.order||0))
        const num=p.chapters.indexOf(c)+1
        const completed=items.filter(t=>t.status==='done').length
        const running=items.some(t=>t.status==='working')
        const selected=task?.chapterId===c.id
        return <article key={c.id} aria-label={'第 '+num+' 章 '+c.title} data-card={c.id} data-paper={c.color}
          className={'paper'+(running?' live':'')+(selected?' focused':'')+(over?.cid===c.id?' drop-on':'')+(drag?.id===c.id?' lifting':'')}
          style={{'--i':Math.min(i,5)} as React.CSSProperties} onDragOver={e=>onDrag(e,c)} onDrop={e=>drop(e,c)}>
          <div className="paper-sheet">
            <div className="paper-head" draggable={!filtering} onDragStart={e=>start(e,'chapter',c.id)}>
              <div className="paper-meta line"><span className="chapter-tag"><Bookmark size={13} fill="currentColor"/>第 {String(num).padStart(2,'0')} 章</span><div className="grow"/>
                {completed>0&&completed===items.length?<CheckCheck size={15}/>:running?<i className="live-dot"/>:null}
                <span className="chapter-count" title={completed+' 项已完成，共 '+items.length+' 项'}>{items.length?completed+'/'+items.length:'暂无任务'}</span>
                <Icon title={'编辑章节「'+c.title+'」'} onClick={()=>show({type:'chapter',id:c.id})}><Ellipsis/></Icon>
              </div>
              <button className="paper-title" title={c.title} onClick={()=>show({type:'chapter',id:c.id})}>{c.title}</button>
            </div>
            <div className="ruled">
              {items.map(t=><div key={t.id} draggable={!t.archived&&!sorted&&!filtering} onDragStart={e=>start(e,'task',t.id)}
                className={'drag-wrap'+(over?.tid===t.id?' insert-before':'')+(drag?.id===t.id?' lifting':'')}><StickyRow t={t}/></div>)}
              {!items.length&&<button className="paper-blank" aria-label={'在空白章节「'+c.title+'」新建任务'} onClick={()=>show({type:'new',chapterId:c.id})}><Plus size={15}/>添加子任务</button>}
            </div>
            {!filtering&&items.length>0&&<button className="add-line" onClick={()=>show({type:'new',chapterId:c.id})} aria-label={'在「'+c.title+'」添加子任务'}><Plus size={14}/>添加子任务</button>}
          </div>
          {i<chapters.length-1&&<Thread running={running}/>}
        </article>
      })}
    </div>
    <div className="paper-bottom line">
      {(edge.left||edge.right)&&<div className="line paper-nav">
        <Icon title="上一章" disabled={!edge.left} onClick={()=>scrollTo(edge.index-1)}><ChevronLeft/></Icon>
        {chapters.length<=10?chapters.map((c,i)=><button key={c.id} aria-label={'定位章节「'+c.title+'」'} data-paper={c.color} aria-pressed={i===edge.index} onClick={()=>scrollTo(i)}/>):<small>{edge.index+1} / {chapters.length}</small>}
        <Icon title="下一章" disabled={!edge.right} onClick={()=>scrollTo(edge.index+1)}><ChevronRight/></Icon>
      </div>}
      <div className="grow"/>
      {!filtering&&<button className="plain add-paper" onClick={add}><Plus size={15}/>添加章节</button>}
      <button className="plain" onClick={()=>show({type:'changes'})}><Eye size={14}/>全部交付</button>
    </div>
  </div>
}

