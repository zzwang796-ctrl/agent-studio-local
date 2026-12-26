import {useState,useEffect,useRef} from 'react'
import {Bell,X} from 'lucide-react'
import {delivered,useApp,member,name,Avatar,Icon,filesTotal,type State} from './core'
function get(key:string){
  try{return localStorage.getItem('as:log:'+key)||''}catch{return ''}
}
function put(key:string,value:string){try{localStorage.setItem('as:log:'+key,value)}catch{}}

// Persist only opaque message IDs. Unread indicators survive switching projects or restarting.
export function useDeliveries(data?:State){
  const last=useRef<Record<string,string>>({})
  const [unread,setUnread]=useState(()=>get('unread').split(',').filter(Boolean))
  const [queue,setQueue]=useState<string[]>([])
  useEffect(()=>{
    if(!data)return
    const ids:string[]=[]
    for(const p of data.projects){
      const items=p.messages.filter(m=>delivered(m)&&m.from!=='me'||m.kind==='error')
      const previous=last.current[p.id]??get(p.id)
      const idx=items.findIndex(m=>m.id===previous)
      if(idx>=0||previous==='empty')ids.push(...items.slice(idx+1).map(m=>m.id))
      last.current[p.id]=items.at(-1)?.id||'empty'
      put(p.id,last.current[p.id])
    }
    if(ids.length){
      setUnread(old=>[...new Set(old.concat(ids))].slice(-500))
      setQueue(old=>old.concat(ids).slice(-12))
    }
  },[data])
  useEffect(()=>put('unread',unread.join(',')),[unread])
  function markRead(ids:string[]){
    setUnread(old=>old.filter(id=>!ids.includes(id)))
    setQueue(q=>q.filter(id=>!ids.includes(id)))
  }
  return {unread,markRead,next:queue[0],dismiss:()=>setQueue(q=>q.slice(1))}
}
export function NoticeButton(){
  const {newItems,show}=useApp()
  return <Icon title="改动与交付" className="notice-btn" onClick={()=>show({type:'changes'})}><Bell/>{!!newItems.length&&<span>{newItems.length>99?'99+':newItems.length}</span>}</Icon>
}
export function DeliveryNotice({id,dismiss}:{id:string,dismiss:()=>void}){
  const {data,p,choose,show,select,markRead}=useApp()
  const project=data.projects.find(pr=>pr.messages.some(m=>m.id===id))
  const msg=project?.messages.find(m=>m.id===id)
  const task=project?.tasks.find(t=>t.id===msg?.taskId)
  const [pause,set]=useState(false)
  useEffect(()=>{
    if(pause)return
    const timer=setTimeout(dismiss,7000)
    return()=>clearTimeout(timer)
  },[id,pause])
  if(!project||!msg)return null
  const r=msg.revision
  const change=r?.files[0]
  const err=msg.kind==='error'
  const who=err?msg.to:msg.from
  const tot=filesTotal(r?.files||[])
  function open(){
    if(!project||!msg)return
    if(project.id!==p.id)choose(project.id)
    markRead([id])
    if(err)select(task?.id)
    else show({type:'preview',id})
  }
  return <aside role="status" className="delivery-notice" onMouseEnter={()=>set(true)} onMouseLeave={()=>set(false)} onFocus={()=>set(true)} onBlur={()=>set(false)}>
    <button className="notice-main" onClick={open}>
      <Avatar person={member(project,who)} size={33}/>
      <span><b>{name(project,who)} {r?'更新了 '+r.files.length+' 个文件':err?'运行异常':msg.kind==='rework'?'退回了这项交付':msg.label==='主管通过'?'审核通过':msg.kind==='question'?'需要你确认':msg.snapshot?'提交了说明，文件无改动':'提交了文字交付'}</b>
        <small>{task?.code} · {change?change.path+(change.start?'  L'+change.start:'')+'  +'+tot.add+' −'+tot.del:msg.text}</small></span>
      <span className="look">{err?'查看':'预览'}</span>
    </button><Icon title="暂时收起提示" onClick={dismiss}><X/></Icon>
  </aside>
}

