import {defaultGemini} from './gemini'
import React, {createContext,useContext,useState,useRef,useEffect} from 'react'
import claudeMark from './assets/claude.svg'
import codexMark from './assets/codex.svg'
import gravityMark from './assets/antigravity.svg'
import geminiMark from './assets/gemini.svg'
import deepseekMark from './assets/deepseek.svg'
import {Layers, Terminal, PenTool, ScanLine, ArrowUpRight, Check, ChevronDown, CircleAlert, CircleCheck, CircleDashed, CircleDotDashed, CirclePause, CircleUserRound, Copy, Hourglass, MessageCircle, X, type LucideIcon} from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export type Provider='antigravity'|'claude'|'codex'|'gemini'|'deepseek'
export type Member={id:string,name:string,role:string,provider:Provider,avatar?:Provider,model:string,instructions:string}
export type Step={agent:string,note:string,output?:string,plan?:boolean,review?:boolean}
export type Status='todo'|'working'|'paused'|'waiting'|'review'|'done'|'error'
export const chips={butter:'奶黄',mint:'薄荷',lilac:'浅紫',sky:'晴蓝',rose:'蔷薇',apricot:'杏橙'}
export type Chapter={id:string,title:string,color:keyof typeof chips}
export type Change={path:string,added:number,removed:number,action:'add'|'del'|'edit',start?:number,end?:number,ranges:{kind:'add'|'del',start:number,end:number}[],rangeCount:number}
export type Revision={version:number,parent:string|null,files:Change[]}
export type Task={id:string,title:string,brief:string,code:string,steps:Step[],index:number,status:Status,priority:'high'|'normal'|'low',discussion:boolean,proposed?:boolean,created:number,updated:number,archived:boolean,error?:string,attempts:number,chapterId?:string,order?:number,head?:string,fileMode?:boolean,versions?:number,depends?:string[],reworks?:number}
export type Msg={attempt?:number,summary?:{status:string,failure?:string},sourceIds?:string[],recipients?:string[],answered?:string[],failures?:{id:string,reason:string}[],delivery?:string,recipient?:string,replyTo?:string,failure?:string,offer?:{status:string,provider?:Provider,tasks?:{owner:string,title:string,brief:string}[]},id:string,from:string,to:string,text:string,at:number,kind:string,source?:string,taskId:string|null,step?:number,label?:string,example?:boolean,duration?:number,provider?:Provider,model?:string,usage?:{input?:number,output?:number},revision?:Revision,snapshot?:string}
export type Project={archived?:boolean,id:string,prefix:string,name:string,demo:boolean,subscription?:boolean,members:Member[],tasks:Task[],messages:Msg[],created:number,chapters:Chapter[],company?:{lead:string,goal:string,summary:string,calls:number,last?:string,briefId:string}}
export function delivered(m:Msg){return !!m.revision||m.kind==='rework'&&!!m.provider||['result','handoff','question','manual'].includes(m.kind)}
export function latest(p:Project,t:Task){return p.messages.findLast(m=>m.taskId===t.id&&delivered(m))}
export function filesTotal(changes:Change[]){return changes.reduce((v,c)=>({add:v.add+c.added,del:v.del+c.removed}),{add:0,del:0})}
export const phaseText={gravityQuota:'检查反重力周额度',gravityLaunch:'启动反重力',account:'检查订阅',launching:'启动 Codex',connected:'已连接',generating:'等待模型回复',reconnecting:'连接中断，正在重连',received:'已收到回复',finalizing:'正在收尾',closed:'整理交付',demo:'本机演练'}
export type Job={taskId:string,start:number,stepStart?:number,phase?:keyof typeof phaseText,origin:number,auto:boolean,limit:number}
export type Proposal={id:string,name?:string,agent:Member,goal:string,demo:boolean,status:'planning'|'ready'|'error',at:number}
export type Batch={pid:string,mode:'round'|'auto',limit:number,used:number,concurrency:number}
export type ChatJob={pid:string,messageId:string,phase:string,phases:Record<string,string>,mode:'reply'|'retry'|'summary',attempt:number,start:number,starts:Record<string,number>}
export type State={chats?:ChatJob[],antigravity:{installed:boolean,ready?:boolean,at?:number,remaining?:number,resets?:number|null,blocked?:boolean,reason?:string},proposals:Proposal[],batches:Batch[],threads:Record<string,number>,requests:{id:string,key:string,draftId?:string,start:number,deadline:number,phase?:keyof typeof phaseText}[],projects:Project[],jobs:Job[],reserve:number,revision:number,account:null|{at:number,windows:{minutes:number,remaining:number,resets:number|null}[],reason:string,ready:boolean},keys:Partial<Record<Provider,'session'|'saved'|null>>}
export type View='home'|'overview'|'tasks'|'chat'|'activity'|'network'
export type DialogState={projectId?:string,provider?:Provider,demo?:boolean,contextHead?:string,model?:string,files?:{path:string,content:string}[],type:'assign'|'handover'|'direct'|'proposal'|'dispatch'|'org'|'new'|'settings'|'member'|'search'|'run'|'edit'|'discussion'|'note'|'import'|'rework'|'rename'|'round'|'message'|'shutdown'|'chapter'|'move'|'preview'|'changes',id?:string,text?:string,title?:string,auto?:boolean,mid?:string,chapterId?:string,sourceId?:string,mode?:'page'|'diff'|'source'|'message',back?:boolean}
export type Action=(data:Record<string,unknown>)=>Promise<any>
export type AppState={
  data:State,p:Project,view:View,task?:Task,pair?:string[],online:boolean,my:string,
  focusMessage?:string,replaying:boolean,highlightMessage:(focus?:{id:string,replay:boolean})=>void,overlay:boolean,
  reduced:boolean,toggleMotion:()=>void,confirmRuns:boolean,toggleRunConfirmation:()=>void,
  show:(d:DialogState|null)=>void,act:Action,report:(s:string)=>void,go:(v:View)=>void,
  select:(id?:string)=>void,choose:(id:string)=>void,link:(ids:string[])=>void,
  dark:boolean,toggleDark:()=>void,unread:number,seen:()=>void,toast:string,
  newItems:string[],markRead:(ids:string[])=>void,focusChapter? :string,centerChapter:(id:string)=>void
}
export const Context=createContext<AppState>(null!)
export const useApp=()=>useContext(Context)
const token=document.querySelector('meta[name=studio]')?.getAttribute('content')||''
export async function request(data?:Record<string,unknown>){
  const r=await fetch(data?'/action':'/state',{method:data?'POST':'GET',headers:{'Content-Type':'application/json','X-Studio-Session':token},body:data?JSON.stringify(data):undefined})
  const b=await r.json()
  if(!r.ok)throw Error(b.error||'请求失败，请重试')
  return b
}
export function messageOf(error:unknown){return error instanceof TypeError?'无法连接本地工作台，请检查服务':error instanceof Error?error.message:'操作未完成'}
export const sources:Record<Provider,{name:string,default:string,service:string,shade:string}>={
  codex:{name:'Codex',default:'',service:'ChatGPT 订阅',shade:'#50d2ae'},
  antigravity:{name:'Antigravity',default:'gemini-4-hydrogen-low',service:'反重力周额度',shade:'#4285f4'},
  claude:{name:'Claude',default:'claude-sonnet-4-6',service:'Anthropic API',shade:'#f0a071'},
  gemini:{name:'Gemini',default:defaultGemini,service:'Google AI API',shade:'#a092fb'},
  deepseek:{name:'DeepSeek',default:'deepseek-flash',service:'DeepSeek API',shade:'#69a5f9'}
}
export const labels:Record<Status,string>={todo:'待开始',working:'运行中',paused:'待继续',waiting:'待回复',review:'待验收',done:'已完成',error:'异常'}
export const tone:Record<Status,string>={todo:'var(--faint)',working:'var(--green)',paused:'var(--blue)',waiting:'var(--yellow)',review:'var(--review)',done:'var(--green)',error:'var(--red)'}
export const icons:Record<Status,LucideIcon>={todo:CircleDashed,working:CircleDotDashed,paused:CirclePause,waiting:MessageCircle,review:Hourglass,done:CircleCheck,error:CircleAlert}
export const priority={high:'高',normal:'中',low:'低'}
export function member(p:Project,id:string){return p.members.find(m=>m.id===id)}
export function name(p:Project,id:string){return member(p,id)?.name||({me:'我',system:'系统',all:'全体成员'} as Record<string,string>)[id]||'成员'}
export function addressed(p:Project,m:Msg){
  if(m.to==='group'&&m.recipients)return m.recipients.map(id=>name(p,id)).join('、')
  return name(p,m.recipient||m.to)
}
export function blockers(p:Project,t:Task){return (t.depends||[]).map(k=>p.tasks.find(x=>x.id===k)!).filter(x=>x&&!['review','done'].includes(x.status))}
export function current(t:Task){return t.steps[Math.min(t.index,t.steps.length-1)]?.agent}
export function done(t:Task){return t.index+(t.status==='done'&&!t.discussion&&!t.depends?1:0)}
export function total(t:Task){return t.steps.length+(t.discussion||t.depends?0:1)}
export function progress(p:Project){
  const tasks=active(p)
  const accepted=tasks.filter(t=>t.status==='done').length
  if(!p.company)return {value:accepted,max:tasks.length,accepted}
  return {value:tasks.reduce((n,t)=>n+done(t),0),max:tasks.reduce((n,t)=>n+total(t),0),accepted}
}
export function active(p:Project){return p.tasks.filter(t=>!t.archived&&!t.discussion)}
export function time(at:number){return new Date(at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})}
export function date(at:number){return new Date(at).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})+' '+time(at)}
export function relative(at:number,now:number){const n=Math.max(0,Math.floor((now-at)/60000));return n<1?'刚刚':n<60?n+' 分钟前':n<1440?Math.floor(n/60)+' 小时前':date(at)}
export function useTime(interval=30000){
  const [now,set]=useState(Date.now)
  useEffect(()=>{const timer=setInterval(()=>set(Date.now()),interval);return()=>clearInterval(timer)},[interval])
  return now
}
export function RunDuration({start}:{start:number}){
  const now=useTime(1000),s=Math.max(0,Math.floor((now-start)/1000))
  return <>{Math.floor(s/60)}:{String(s%60).padStart(2,'0')}</>
}
export function useWidth<T extends HTMLElement>(){
  const ref=useRef<T>(null)
  const [width,set]=useState(0)
  useEffect(()=>{
    if(!ref.current)return
    const o=new ResizeObserver(([e])=>set(Math.round(e.contentRect.width)))
    o.observe(ref.current)
    return()=>o.disconnect()
  },[])
  return [ref,width] as const
}
type Btn=React.ButtonHTMLAttributes<HTMLButtonElement>
export function Icon({title,children,className='',...props}:Btn&{title:string}){
  return <button aria-label={title} title={title} className={'icon '+className} type="button" {...props}>{children}</button>
}
export function BusyButton({run,children,disabled,...rest}:Omit<Btn,'onClick'>&{run:()=>Promise<unknown>}){
  const [busy,set]=useState(false)
  const {report}=useApp()
  return <button {...rest} disabled={disabled||busy} onClick={()=>{set(true);run().catch(e=>report(messageOf(e))).finally(()=>set(false))}}>{busy?<i className="spinner"/>:children}</button>
}
export function Select({children,className='',...props}:React.SelectHTMLAttributes<HTMLSelectElement>){
  return <span className={'select '+className}><select {...props}>{children}</select><ChevronDown size={14}/></span>
}
export function GravityModel({value,onChange}:{value:string,onChange:(m:string)=>void}){
  return <Select aria-label="反重力模型" value={value} onChange={e=>onChange(e.target.value)}>
    {['4-hydrogen','helium'].map(id=><optgroup key={id} label={id==='helium'?'Gemini Helium':'Gemini Hydrogen'}>
      {['low','medium','high','xhigh'].map((level,i)=><option key={level} value={'gemini-'+id+'-'+level}>{id==='helium'?'Helium':'Hydrogen'} · {['低','中','高','超高'][i]}</option>)}
    </optgroup>)}
  </Select>
}
export function needsKey(provider:Provider){return provider!=='antigravity'&&provider!=='codex'}
export function gravityLabel(data:State){
  const g=data.antigravity
  return !g.installed?'未安装':g.ready===false?'待检查':g.blocked?'已暂停':g.remaining===undefined?'周额度':'周余 '+g.remaining+'%'
}
const brands={antigravity:gravityMark,codex:codexMark,claude:claudeMark,gemini:geminiMark,deepseek:deepseekMark}
const roles={antigravity:ArrowUpRight,codex:Terminal,claude:Layers,gemini:PenTool,deepseek:ScanLine}
export function Avatar({person,size=32,me=false}:{person?:Member,size?:number,me?:boolean}){
  const box={width:size,height:size}
  if(!person)return <span className="avatar me" style={box}>{me?<b style={{fontSize:size*.47}}>我</b>:<CircleUserRound size={size*.73}/>}</span>
  // A subscription team can share one model. A role icon identifies its members.
  const Role=person.avatar&&roles[person.avatar]
  return <span className={'avatar '+(Role?'role '+person.avatar:'provider '+person.provider)} style={box} aria-hidden="true">
    {Role?<Role/>:<img src={brands[person.provider]} draggable={false} alt=""/>}
  </span>
}
export function Mark({p}:{p:Project}){
  return <svg viewBox="0 0 24 24" aria-hidden="true" width={18} height={18} className="mark" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
    {p.demo?<><circle cx="12" cy="12" r="7.4"/><ellipse cx="12" cy="12" rx="12.2" ry="3.65" transform="rotate(-38 12 12)"/></>:<path d="M2.5 6a2 2 0 0 1 2-2h5l2.6 3H20a1.5 1.5 0 0 1 1.5 1.5V18a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2Z"/>}
  </svg>
}
export function StatusIcon({t,text=true}:{t:Task,text?:boolean}){
  const I=icons[t.status]
  return <span className={'status '+t.status} style={{color:tone[t.status]}} title={labels[t.status]}><I size={15}/>{text?labels[t.status]:null}</span>
}
export function Meter({value,max,label}:{value:number,max:number,label?:string}){
  return <span className="meter" role="progressbar" aria-label={label||'进度'} aria-valuenow={value} aria-valuemax={max||1} aria-valuemin={0}><i style={{width:(max?value/max*100:0)+'%'}}/></span>
}
export function CopyBtn({text}:{text:string}){
  const [ok,set]=useState(false)
  const {report}=useApp()
  return <Icon title={ok?'已复制':'复制内容'} onClick={()=>navigator.clipboard.writeText(text).then(()=>{set(true);setTimeout(()=>set(false),1600)}).catch(()=>report('无法访问剪贴板，请选中文本后复制'))}>{ok?<Check/>:<Copy/>}</Icon>
}
export function Markdown({text}:{text:string}){
  return <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{
    img:({alt})=><span>[图片 {alt}]</span>,
    a:({href,children})=>href&&/^https?:\/\//i.test(href)?<a href={href} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight size={12}/></a>:<span>{children}</span>,
    input:({checked})=><input type="checkbox" disabled checked={!!checked}/>,
    pre:({children})=><pre>{children}</pre>
  }}>{text}</ReactMarkdown></div>
}
export function Empty({title,desc,children}:{title:string,desc?:string,children?:React.ReactNode}){
  return <div className="empty"><b>{title}</b>{desc&&<p>{desc}</p>}{children}</div>
}
export function Clear({onClick}:{onClick:()=>void}){return <Icon title="清除筛选" onClick={onClick}><X/></Icon>}

