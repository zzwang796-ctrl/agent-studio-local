import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {ArrowRight,ChevronRight,Eye,Pause,Play,RotateCcw,SkipBack,SkipForward,X} from 'lucide-react'
import {Avatar,Icon,member,name,time,useApp,type Msg} from './core'

type Clip={rows:Msg[],index:number,playing:boolean,finished:boolean}
const interval=3600

export function useRelay(rows:Msg[],scope:string,busy:boolean){
  const {p,highlightMessage,overlay}=useApp()
  const [clip,set]=useState<Clip>()
  const [delivery,announce]=useState<Msg>()
  const cursor=useRef(p.messages.at(-1)?.id)
  const remaining=useRef(interval)
  const current=clip?.rows[clip.index]
  const pause=()=>set(s=>s?.playing?{...s,playing:false}:s)
  const end=()=>set(undefined)
  const start=()=>{if(rows.length)set({rows,index:0,playing:true,finished:false})}
  function seek(index:number){
    set(s=>s&&{...s,index:Math.max(0,Math.min(index,s.rows.length-1)),playing:false,finished:false})
  }
  function toggle(){
    set(s=>s&&(s.finished?{...s,index:0,playing:true,finished:false}:{...s,playing:!s.playing}))
  }
  useLayoutEffect(()=>{end();announce(undefined)},[scope,busy])
  useLayoutEffect(()=>{
    // Redrawing the chart, selecting a pair or opening a task must never simulate a new handoff.
    const boundary=cursor.current?p.messages.findIndex(m=>m.id===cursor.current):-1
    cursor.current=p.messages.at(-1)?.id
    if(boundary===p.messages.length-1)return
    const fresh=p.messages.slice(boundary+1).findLast(m=>rows.includes(m))
    if(fresh){end();announce(fresh)}
  },[p.messages,rows])
  useEffect(()=>{
    if(!delivery)return
    const id=setTimeout(()=>announce(undefined),2550)
    return()=>clearTimeout(id)
  },[delivery])
  useEffect(()=>{
    const hide=()=>{if(document.hidden)pause()}
    document.addEventListener('visibilitychange',hide)
    return()=>document.removeEventListener('visibilitychange',hide)
  },[])
  useEffect(()=>{if(overlay)pause()},[overlay])
  useEffect(()=>{remaining.current=interval},[current,clip?.finished])
  useEffect(()=>{
    if(!clip?.playing)return
    const start=performance.now()
    const id=setTimeout(()=>{
      set(s=>!s?.playing?s:s.index===s.rows.length-1?{...s,playing:false,finished:true}:{...s,index:s.index+1})
    },remaining.current)
    return()=>{clearTimeout(id);remaining.current=Math.max(16,remaining.current-(performance.now()-start))}
  },[clip])
  const signal=current||delivery
  useLayoutEffect(()=>{
    highlightMessage(signal?{id:signal.id,replay:!!clip}:undefined)
    return()=>highlightMessage(undefined)
  },[signal?.id,!!clip,highlightMessage])
  return {clip,current,signal,delivery,start,toggle,end,pause,seek}
}
type Player=ReturnType<typeof useRelay>

export function PlayControls({player}:{player:Player}){
  const {clip,seek,toggle,end}=player
  if(!clip)return null
  const {index,rows,playing,finished}=clip
  return <div className="replay-controls line" role="group" aria-label="消息回放">
    <span className="replay-count">{index+1} / {rows.length}</span>
    <Icon title="上一条消息" disabled={!index} onClick={()=>seek(index-1)}><SkipBack/></Icon>
    <Icon className="play-toggle" title={finished?'重新回放':playing?'暂停回放':'继续回放'} onClick={toggle}>{finished?<RotateCcw/>:playing?<Pause/>:<Play/>}</Icon>
    <Icon title="下一条消息" disabled={index===rows.length-1} onClick={()=>seek(index+1)}><SkipForward/></Icon>
    <Icon title="关闭回放" onClick={end}><X/></Icon>
  </div>
}

export function Caption({player}:{player:Player}){
  const {p,show}=useApp()
  const {clip,current:m,seek,pause}=player
  if(!clip||!m)return null
  const task=p.tasks.find(t=>t.id===m.taskId)
  const {index,rows}=clip
  const open=()=>{pause();show({type:m.revision?'preview':'message',id:m.id})}
  return <div className="replay-caption">
    <div className="replay-timeline">
      <span style={{width:index/rows.length*100+'%'}}/>
      <i key={m.id+Number(clip.finished)} style={{left:index/rows.length*100+'%',width:100/rows.length+'%',animationDuration:interval+'ms'}}/>
      <input type="range" aria-label="回放进度" min={1} max={rows.length} value={index+1} onChange={e=>seek(+e.target.value-1)}/>
    </div>
    <button className="play-excerpt line" onClick={open} title={m.revision?'预览这次文件改动':'查看这条消息的原文'}>
      <span className="play-content line" key={m.id}>
        <Avatar person={member(p,m.from)} size={29}/>
        <span className="now-message">
          <span className="line"><b>{name(p,m.from)}</b><ArrowRight size={13}/><span>{name(p,m.to)}</span>{task&&<small>{task.code}</small>}<time>{time(m.at)}</time></span>
          <span className="spoken">{m.text}</span>
        </span>
      </span>
      <span className="read-now line">{m.revision?<><Eye size={14}/>预览</>:<>原文<ChevronRight size={14}/></>}</span>
    </button>
  </div>
}
